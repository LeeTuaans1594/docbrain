import { describe, expect, it, vi } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { gradeQuiz } from "./schema";
import { getOrGenerateQuiz } from "./service";

async function seedReadyDoc(repo: MemoryDocumentRepo, userId = "u1") {
  const doc = await repo.create({ userId, title: "Học máy", kind: "pdf", sizeBytes: 1000, unitCount: 2 });
  await repo.upsertUnits(userId, doc.id, [
    { index: 1, label: "Trang 1", text: "Hồi quy tuyến tính dự đoán giá trị liên tục." },
    { index: 2, label: "Trang 2", text: "Sai số bình phương trung bình (MSE) dùng để đánh giá mô hình." },
  ]);
  await repo.update(userId, doc.id, { status: "ready" });
  return doc;
}

describe("F06 getOrGenerateQuiz & gradeQuiz", () => {
  it("generates validated 4-option MCQs with citations and caches by (count, difficulty)", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const spy = vi.spyOn(llm, "generateJson");
    const doc = await seedReadyDoc(repo);

    const first = await getOrGenerateQuiz(
      { repo, llm },
      { userId: "u1", documentId: doc.id, count: 3, difficulty: "medium" },
    );
    expect(first.cached).toBe(false);
    expect(first.artifact.questions).toHaveLength(3);
    for (const q of first.artifact.questions) {
      expect(q.options).toHaveLength(4);
      expect(q.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex).toBeLessThanOrEqual(3);
      expect(q.source.label).toMatch(/Trang [12]/);
    }
    expect(spy).toHaveBeenCalledTimes(1);

    // Cache hit
    const second = await getOrGenerateQuiz(
      { repo, llm },
      { userId: "u1", documentId: doc.id, count: 3, difficulty: "medium" },
    );
    expect(second.cached).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);

    // Grading logic
    const grade = gradeQuiz(first.artifact.questions, { 1: 0, 2: 1, 3: 0 });
    expect(grade).toEqual({ score: 2, total: 3, wrongIds: [2] });
  });
});

