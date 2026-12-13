import { describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { ingestBatch } from "@/features/documents/service";
import { computeConceptMastery } from "./schema";
import { evaluateFeynmanExplanation, getOrGenerateConcepts, setConceptMasteryStatus } from "./service";

describe("Core Concepts & Mastery Tracker", () => {
  it("generates grounded concepts, caches them, and persists mastery status updates", async () => {
    const repo = new MemoryDocumentRepo();
    const llm = new MockLlm();
    const userId = "u1";

    const doc = await repo.create({
      userId,
      title: "Học máy căn bản",
      kind: "pdf",
      sizeBytes: 1024,
      unitCount: 2,
    });
    await ingestBatch(
      { repo, llm },
      { id: userId, email: "u1@test.local" },
      doc.id,
      {
        units: [
          { index: 1, label: "Trang 1", text: "Hồi quy tuyến tính mô hình hóa quan hệ tuyến tính giữa biến đầu vào và đầu ra." },
          { index: 2, label: "Trang 2", text: "Hàm mất mát MSE đo sai số bình phương trung bình giữa dự đoán và giá trị thực." },
        ],
        final: true,
      },
    );

    const first = await getOrGenerateConcepts({ repo, llm }, { userId, documentId: doc.id });
    expect(first.cached).toBe(false);
    expect(first.artifact.concepts.length).toBeGreaterThanOrEqual(2);
    expect(first.artifact.concepts[0].status).toBe("untested");

    const second = await getOrGenerateConcepts({ repo, llm }, { userId, documentId: doc.id });
    expect(second.cached).toBe(true);

    const updated1 = await setConceptMasteryStatus(
      { repo },
      { userId, documentId: doc.id, conceptId: 1, status: "mastered" },
    );
    const updated2 = await setConceptMasteryStatus(
      { repo },
      { userId, documentId: doc.id, conceptId: 2, status: "weak" },
    );

    const stats = computeConceptMastery(updated2.concepts);
    expect(updated1.concepts[0].status).toBe("mastered");
    expect(stats.mastered).toBe(1);
    expect(stats.weak).toBe(1);
    expect(stats.percent).toBe(Math.round((1 / stats.total) * 100));

    const feynman = await evaluateFeynmanExplanation(
      { repo, llm },
      { userId, documentId: doc.id, conceptId: 2, explanation: "MSE đo bình phương sai số trung bình giữa dự đoán và thực tế." },
    );
    expect(feynman.result.score).toBeGreaterThanOrEqual(75);
    expect(feynman.artifact.concepts[1].status).toBe("mastered");
  });
});
