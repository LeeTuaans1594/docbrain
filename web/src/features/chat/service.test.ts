import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { createDocument, ingestBatch, ValidationError, type Deps } from "@/features/documents/service";
import { MAX_PEER_DOCS, prepareAnswer } from "./service";
import { NOT_FOUND } from "./prompts";

const user = { id: "u1", email: "" };
let deps: Deps;
let docId: string;

async function collect(stream: AsyncIterable<string>) {
  let s = "";
  for await (const t of stream) s += t;
  return s;
}

beforeEach(async () => {
  deps = { repo: MemoryDocumentRepo.fresh(), llm: new MockLlm() };
  const d = await createDocument(deps, user, { title: "ML", kind: "pdf", sizeBytes: 10, unitCount: 3 });
  docId = d.id;
  await ingestBatch(deps, user, docId, {
    final: true,
    units: [
      { index: 1, label: "Trang 1", text: "Học máy là một nhánh của trí tuệ nhân tạo, cho phép máy tính học từ dữ liệu." },
      { index: 2, label: "Trang 2", text: "Hồi quy tuyến tính dùng sai số bình phương trung bình (MSE) để đánh giá mô hình." },
      { index: 3, label: "Trang 3", text: "Mạng nơ-ron gồm nhiều lớp. Lan truyền ngược tính đạo hàm hiệu quả." },
    ],
  });
});

describe("prepareAnswer", () => {
  it("retrieves the right page (even without diacritics) and cites it", async () => {
    const { sources, stream } = await prepareAnswer(deps, user, docId, { question: "hoi quy tuyen tinh danh gia bang gi?" });
    const answer = await collect(stream);
    const cited = Number(answer.match(/\[S(\d+)\]/)?.[1]);
    const src = sources.find((s) => s.sid === cited)!;
    expect(src.label).toBe("Trang 2");
    expect(answer).toContain("sai số bình phương trung bình");
    expect(src.snippet.length).toBeGreaterThan(10);
  });

  it("returns NOT_FOUND when nothing relevant matches", async () => {
    const { stream } = await prepareAnswer(deps, user, docId, { question: "thủ đô của Pháp là gì" });
    expect(await collect(stream)).toBe(NOT_FOUND);
  });

  it("rejects empty or too-long questions", async () => {
    await expect(prepareAnswer(deps, user, docId, { question: " " })).rejects.toBeInstanceOf(ValidationError);
    await expect(prepareAnswer(deps, user, docId, { question: "x".repeat(1001) })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("does not answer from another user's document", async () => {
    await expect(prepareAnswer(deps, { id: "u2", email: "" }, docId, { question: "học máy" })).rejects.toThrow(
      "not_found",
    );
  });

  it("automatically links knowledge across documents with the same AI subject tag and isolates khac noise", async () => {
    // Upload two Math documents (auto-classified as `toan`) and one gibberish noise document (`khac`)
    const mathA = await createDocument(deps, user, { title: "Giải tích 1", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    await ingestBatch(deps, user, mathA.id, {
      final: true,
      units: [
        {
          index: 1,
          label: "Trang 1",
          text: "Giải tích toán học: đạo hàm và tích phân hàm số liên tục trên miền xác định.",
        },
      ],
    });

    const mathB = await createDocument(deps, user, { title: "Giải tích 2", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    await ingestBatch(deps, user, mathB.id, {
      final: true,
      units: [
        {
          index: 1,
          label: "Trang 1",
          text: "Định lý cơ bản của giải tích toán học dùng công thức Newton-Leibniz để tính tích phân xác định.",
        },
      ],
    });

    const noiseDoc = await createDocument(deps, user, { title: "Bai nhap", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    await ingestBatch(deps, user, noiseDoc.id, {
      final: true,
      units: [
        {
          index: 1,
          label: "Trang 1",
          text: "asdf qwerty haha hihi linh tinh tầm bậy Newton-Leibniz.",
        },
      ],
    });

    // Ask inside mathA about Newton-Leibniz (which is in mathB, sharing the `toan` tag)
    const { sources, stream } = await prepareAnswer(deps, user, mathA.id, {
      question: "Công thức Newton-Leibniz dùng để tính gì?",
    });
    const answer = await collect(stream);
    expect(answer).toContain("Newton-Leibniz");
    expect(sources.some((s) => s.documentId === mathB.id)).toBe(true);
    expect(sources.some((s) => s.documentId === noiseDoc.id)).toBe(false);
  });

  it("caps category-scope RAG peer search fanout to MAX_PEER_DOCS (Defect D regression)", async () => {
    const mathIds: string[] = [];
    for (let i = 0; i < 8; i++) {
      const d = await createDocument(deps, user, { title: `Đại số ${i + 1}`, kind: "pdf", sizeBytes: 10, unitCount: 1 });
      await ingestBatch(deps, user, d.id, {
        final: true,
        units: [
          {
            index: 1,
            label: "Trang 1",
            text: `Giải tích toán học đạo hàm tích phân ma trận định thức phần ${i + 1}.`,
          },
        ],
      });
      await deps.repo.saveArtifact(user.id, d.id, "classification", {
        version: 2,
        category: "toan",
        label: "Toán học",
        shortLabel: "Toán",
        icon: "📐",
        confidence: 0.95,
        isNoise: false,
      });
      mathIds.push(d.id);
    }

    const searchSpy = vi.spyOn(deps.repo, "searchChunks");
    await prepareAnswer(deps, user, mathIds[0]!, { question: "ma trận định thức là gì?", scope: "category" });
    // Current doc + at most MAX_PEER_DOCS peers (1 + 4 = 5)
    expect(searchSpy.mock.calls.length).toBeLessThanOrEqual(1 + MAX_PEER_DOCS);
  });
});

