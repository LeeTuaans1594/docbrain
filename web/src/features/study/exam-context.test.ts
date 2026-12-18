import { describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { formatAiActionError, QUOTA_429_GUIDANCE_VI } from "@/server/ai-error";
import { EXAM_BANK_ARTIFACT_KEY, reprocessStoredDocument } from "@/features/documents/service";
import { EXAM_SOLVED_KEY, type SolvedExamArtifact } from "@/features/quiz/schema";
import { buildVerifiedExamContext } from "./exam-context";

describe("Unified Exam Truth, Failed-Doc Recovery & Quota Error Guidance", () => {
  it("builds authoritative verified exam context from solved exam artifact", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const doc = await repo.create({
      userId: "u1",
      title: "DE CUONG QP10",
      kind: "docx",
      sizeBytes: 4096,
      unitCount: 1,
    });
    const solved: SolvedExamArtifact = {
      mcqs: [
        {
          id: 1,
          questionNumber: 1,
          displayLabel: "Bài 4 · Câu 1",
          question: "Độ tuổi chịu trách nhiệm vi phạm hành chính về mọi vi phạm là từ đủ bao nhiêu tuổi?",
          options: ["14 tuổi", "16 tuổi", "18 tuổi", "20 tuổi"],
          correctIndices: [1],
          provenance: "source_marked",
          domainBasis: "Điều 5 Luật Xử lý vi phạm hành chính",
          explanation: "Người từ đủ 16 tuổi trở lên bị xử phạt vi phạm hành chính về mọi vi phạm hành chính.",
          source: { sid: 1, unitStart: 1, unitEnd: 1, label: "Mục 1", snippet: "Câu 1" },
        },
      ],
      essays: [],
      solvedMcqCount: 1,
      totalMcqCount: 1,
      complete: true,
      generatedAt: new Date().toISOString(),
    };
    await repo.saveArtifact("u1", doc.id, EXAM_SOLVED_KEY, solved);

    const ctx = await buildVerifiedExamContext(repo, {
      userId: "u1",
      documentId: doc.id,
      language: "vi",
    });
    expect(ctx).toContain("BẢNG ĐÁP ÁN ĐỀ THI ĐÃ KIỂM CHỨNG");
    expect(ctx).toContain("B. 16 tuổi");
    expect(ctx).toContain("Điều 5 Luật Xử lý vi phạm hành chính");
  });

  it("falls back to source_marked answers in exam_bank when exam_solved is not yet generated", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const doc = await repo.create({
      userId: "u1",
      title: "DE CUONG",
      kind: "docx",
      sizeBytes: 2048,
      unitCount: 1,
    });
    await repo.saveArtifact("u1", doc.id, EXAM_BANK_ARTIFACT_KEY, {
      mcqs: [
        {
          id: 1,
          questionNumber: 1,
          displayLabel: "Câu 1",
          unitIndex: 1,
          question: "Mức nồng độ cồn bị cấm khi lái xe mô tô?",
          options: ["Trên 0.25mg", "Mọi mức nồng độ cồn (> 0)"],
          sourceCorrectIndices: [1],
          sourceSignal: "bold",
        },
      ],
      essays: [],
      answeredCount: 1,
      unansweredCount: 0,
    });

    const ctx = await buildVerifiedExamContext(repo, {
      userId: "u1",
      documentId: doc.id,
      language: "vi",
    });
    expect(ctx).toContain("B. Mọi mức nồng độ cồn (> 0)");
  });

  it("recovers a failed document in 1 step when parsed units are already stored", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const doc = await repo.create({
      userId: "u1",
      title: "Kiem tra TypeScript va Tailwind",
      kind: "docx",
      sizeBytes: 12000,
      unitCount: 2,
    });
    await repo.upsertUnits("u1", doc.id, [
      { index: 1, label: "Slide 1: TypeScript Generics", text: "TypeScript generics allow reusable type-safe components and utility types." },
      { index: 2, label: "Slide 2: Tailwind CSS v4", text: "Tailwind CSS v4 uses CSS-first @theme tokens for fast responsive styling." },
    ]);
    await repo.update("u1", doc.id, { status: "failed", error: "ingest_failed" });

    const recovered = await reprocessStoredDocument({ repo, llm }, { id: "u1", email: "u1@test.local" }, doc.id);
    expect(recovered.status).toBe("ready");
    expect(recovered.error).toBeUndefined();
    expect(recovered.progress.chunksTotal).toBeGreaterThan(0);
    expect(recovered.progress.artifacts?.["source_format"]).toBe("pptx");
  });

  it("translates HTTP 429 quota errors into student-friendly BYOK guidance", () => {
    const err = Object.assign(new Error("429 RESOURCE_EXHAUSTED: Quota exceeded"), { status: 429 });
    expect(formatAiActionError(err, "Lỗi chung")).toBe(QUOTA_429_GUIDANCE_VI);
  });
});

