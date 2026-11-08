import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { createDocument, ingestBatch, ValidationError, type Deps } from "@/features/documents/service";
import { prepareAnswer } from "./service";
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
});

