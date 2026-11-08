import { describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { filterGlossaryTerms } from "./schema";
import { getOrGenerateGlossary } from "./service";

describe("Bilingual glossary (F09)", () => {
  it("filters terms case- and diacritic-insensitively", () => {
    const terms = [
      {
        term: "Hồi quy tuyến tính",
        translation: "Linear Regression",
        definition: "Mô hình dự đoán biến phụ thuộc liên tục.",
        source: { sid: 1, unitStart: 1, unitEnd: 1, label: "Trang 1", snippet: "Hồi quy tuyến tính" },
      },
      {
        term: "Sai số bình phương trung bình",
        translation: "Mean Squared Error (MSE)",
        definition: "Hàm mất mát đo khoảng cách bình phương.",
        source: { sid: 2, unitStart: 2, unitEnd: 2, label: "Trang 2", snippet: "MSE" },
      },
    ];
    expect(filterGlossaryTerms(terms, "hoi quy")).toHaveLength(1);
    expect(filterGlossaryTerms(terms, "mse")).toHaveLength(1);
    expect(filterGlossaryTerms(terms, "")).toHaveLength(2);
  });

  it("generates and caches glossary terms with citations", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const doc = await repo.create({ userId: "u1", title: "ML", kind: "pdf", sizeBytes: 500, unitCount: 1 });
    await repo.upsertUnits("u1", doc.id, [
      { index: 1, label: "Trang 1", text: "Hồi quy tuyến tính là thuật toán học có giám sát." },
    ]);
    await repo.update("u1", doc.id, { status: "ready" });

    const first = await getOrGenerateGlossary({ repo, llm }, { userId: "u1", documentId: doc.id });
    expect(first.cached).toBe(false);
    expect(first.artifact.terms.length).toBeGreaterThan(0);

    const second = await getOrGenerateGlossary({ repo, llm }, { userId: "u1", documentId: doc.id });
    expect(second.cached).toBe(true);
  });
});

