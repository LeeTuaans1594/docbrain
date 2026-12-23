import { describe, expect, it, vi } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { AutonomousExtractiveLlm } from "@/server/adapters/autonomous/extractive-llm";
import { gradeExamPractice, gradeQuiz, recordQuizAttempt } from "./schema";
import { getOrGenerateQuiz, getOrSolveUploadedExam } from "./service";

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

  it("records quiz attempts and aggregates weak-spot units (F19)", () => {
    const h1 = recordQuizAttempt(null, {
      score: 2,
      total: 3,
      difficulty: "medium",
      wrongUnits: [{ unitStart: 2, label: "Trang 2", snippet: "Sai số bình phương trung bình" }],
    });
    expect(h1.attempts).toHaveLength(1);
    expect(h1.masteryPercentage).toBe(67);
    expect(h1.weakUnits[0]).toMatchObject({ unitStart: 2, missCount: 1 });

    const h2 = recordQuizAttempt(h1, {
      score: 1,
      total: 3,
      difficulty: "hard",
      wrongUnits: [
        { unitStart: 2, label: "Trang 2", snippet: "Sai số bình phương trung bình" },
        { unitStart: 1, label: "Trang 1", snippet: "Hồi quy tuyến tính" },
      ],
    });
    expect(h2.attempts).toHaveLength(2);
    expect(h2.masteryPercentage).toBe(50);
    expect(h2.weakUnits[0]).toMatchObject({ unitStart: 2, missCount: 2 });
    expect(h2.weakUnits[1]).toMatchObject({ unitStart: 1, missCount: 1 });
  });

  it("solves uploaded exam banks progressively (preserving source_marked multi-answers, solving unanswered items, and grading essays)", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const doc = await seedReadyDoc(repo);
    await repo.saveArtifact("u1", doc.id, "exam_bank", {
      mcqs: [
        {
          id: 1,
          questionNumber: 1,
          displayLabel: "Bài 4 · Câu 1",
          section: "Bài 4",
          unitIndex: 1,
          question: "Độ tuổi chịu trách nhiệm mọi vi phạm hành chính?",
          options: ["14 tuổi", "16 tuổi", "18 tuổi", "20 tuổi"],
          sourceCorrectIndices: [1],
          sourceSignal: "bold",
        },
        {
          id: 2,
          questionNumber: 2,
          displayLabel: "Bài 6 · Câu 2",
          section: "Bài 6",
          unitIndex: 2,
          question: "Chọn các hành vi bị cấm (Đúng - Sai):",
          options: ["Học bài", "Tấn công mạng", "Phát tán mã độc", "Đọc sách"],
          sourceCorrectIndices: [1, 2],
          sourceSignal: "color",
        },
        {
          id: 3,
          questionNumber: 3,
          displayLabel: "Bài 6 · Câu 3",
          section: "Bài 6",
          unitIndex: 2,
          question: "Câu chưa có đáp án sẵn trong đề?",
          options: ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],
        },
      ],
      essays: [
        {
          id: 1,
          questionNumber: 1,
          displayLabel: "Tự luận · Câu 1",
          section: "III. Tự luận",
          unitIndex: 2,
          prompt: "Em hãy nêu biện pháp bảo vệ thông tin cá nhân trên mạng.",
          points: "3đ",
        },
      ],
      answeredCount: 2,
      unansweredCount: 1,
    });

    const solved = await getOrSolveUploadedExam({ repo, llm }, { userId: "u1", documentId: doc.id, solveAll: true });
    expect(solved.artifact).not.toBeNull();
    expect(solved.artifact!.complete).toBe(true);
    expect(solved.artifact!.mcqs).toHaveLength(3);
    expect(solved.artifact!.essays).toHaveLength(1);
    expect(solved.artifact!.mcqs[0]!.provenance).toBe("source_marked");
    expect(solved.artifact!.mcqs[0]!.correctIndices).toEqual([1]);
    expect(solved.artifact!.mcqs[1]!.correctIndices).toEqual([1, 2]);
    expect(solved.artifact!.mcqs[2]!.provenance).toBe("ai_verified");

    const grade = gradeExamPractice(solved.artifact!.mcqs, {
      1: [1],
      2: [1], // missed index 2 on multi-choice -> wrong!
      3: [0],
    });
    expect(grade).toEqual({ score: 2, total: 3, wrongIds: [2] });
  });

  it("never leaks hardcoded QP10 legal facts into generic exam prompts (Defect A regression)", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const spy = vi.spyOn(llm, "generateJson");
    const doc = await seedReadyDoc(repo);
    await repo.saveArtifact("u1", doc.id, "exam_bank", {
      mcqs: [
        {
          id: 1,
          questionNumber: 1,
          displayLabel: "Câu 1",
          unitIndex: 1,
          question: "Độ phức tạp tìm kiếm của B+ Tree là gì?",
          options: ["O(1)", "O(log N)", "O(N)", "O(N^2)"],
          sourceCorrectIndices: [1],
          sourceSignal: "bold",
        },
        {
          id: 2,
          questionNumber: 2,
          displayLabel: "Câu 2",
          unitIndex: 2,
          question: "Chuẩn 3NF loại bỏ loại phụ thuộc hàm nào?",
          options: ["Toàn phần", "Bắc cầu", "Tầm thường", "Đa trị"],
        },
      ],
      essays: [],
      answeredCount: 1,
      unansweredCount: 1,
    });

    await getOrSolveUploadedExam({ repo, llm }, { userId: "u1", documentId: doc.id, solveAll: true });
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const call of spy.mock.calls) {
      const sys = call[0].system ?? "";
      expect(sys).not.toMatch(/Luật Xử lý VPHC|16 tuổi|50 cm3/i);
    }
  });

  it("honestly abstains on blind MCQs in 0-Token autonomous-local mode and excludes unkeyed items from grading (Defect B2)", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const autoLlm = new AutonomousExtractiveLlm("autonomous-local");
    const doc = await seedReadyDoc(repo);
    await repo.saveArtifact("u1", doc.id, "exam_bank", {
      mcqs: [
        {
          id: 1,
          questionNumber: 1,
          displayLabel: "Câu 1",
          unitIndex: 1,
          question: "Câu đã đánh dấu gốc?",
          options: ["A", "B", "C", "D"],
          sourceCorrectIndices: [1],
          sourceSignal: "bold",
        },
        {
          id: 2,
          questionNumber: 2,
          displayLabel: "Câu 2",
          unitIndex: 2,
          question: "Câu mù chưa có đáp án gốc?",
          options: ["A", "B", "C", "D"],
        },
      ],
      essays: [],
      answeredCount: 1,
      unansweredCount: 1,
    });

    const solved = await getOrSolveUploadedExam({ repo, llm: autoLlm }, { userId: "u1", documentId: doc.id, solveAll: true });
    const q1 = solved.artifact!.mcqs.find((m) => m.id === 1)!;
    const q2 = solved.artifact!.mcqs.find((m) => m.id === 2)!;
    expect(q1.provenance).toBe("source_marked");
    expect(q1.correctIndices).toEqual([1]);
    expect(q2.provenance).toBe("needs_review");
    expect(q2.correctIndices).toEqual([]);
    expect(q2.reviewNote).toBeTruthy();

    // Unkeyed q2 must NOT penalize student or inflate total
    const grade = gradeExamPractice(solved.artifact!.mcqs, { 1: [1], 2: [0] });
    expect(grade).toEqual({ score: 1, total: 1, wrongIds: [] });
  });

  it("forces provenance=needs_review on unanswered MCQs containing [Hình/Công thức] even when LLM answers (Wave 2 Spec 2.2)", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const doc = await seedReadyDoc(repo);
    await repo.saveArtifact("u1", doc.id, "exam_bank", {
      mcqs: [
        {
          id: 1,
          questionNumber: 1,
          displayLabel: "Câu 1",
          unitIndex: 1,
          question: "Cho mạch điện như [Hình/Công thức]. Tính cường độ dòng điện I?",
          options: ["1A", "2A", "3A", "4A"],
        },
      ],
      essays: [],
      answeredCount: 0,
      unansweredCount: 1,
    });

    const solved = await getOrSolveUploadedExam({ repo, llm }, { userId: "u1", documentId: doc.id, solveAll: true });
    expect(solved.artifact!.mcqs[0]!.provenance).toBe("needs_review");
    expect(solved.artifact!.mcqs[0]!.reviewNote).toMatch(/hình vẽ|công thức ảnh/i);
  });
});

