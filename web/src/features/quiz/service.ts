import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { buildUnitSources } from "@/features/study/sources";
import { analyzeDocumentProfile, domainGuidance, type DocumentProfile } from "@/features/study/doc-profile";
import {
  QUIZ_DIFFICULTY_LABELS,
  QuizLlmSchema,
  type QuizArtifact,
  type QuizDifficulty,
  type QuizQuestion,
} from "./schema";

export interface QuizDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

const EN_DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  easy: "Easy (Recall & basic recognition)",
  medium: "Medium (Comprehension & application)",
  hard: "Hard (Deep analysis & nuance)",
};

function buildQuizSystemPrompt(profile: DocumentProfile): string {
  const guidance = domainGuidance(profile);
  if (profile.language === "en") {
    const examExtra =
      profile.contentKind === "exam_or_practice"
        ? "4. Because this document is an English test/exam (e.g., TOEIC/IELTS), create REAL English practice questions (grammar, vocabulary, sentence completion, or reading comprehension) directly from the passages/items. NEVER ask meta-questions about test directions, page headers, or exam formatting."
        : "4. Focus on substantive concepts, reasoning, and facts from the passages.";
    return [
      "You are an expert university instructor creating a multiple-choice quiz strictly grounded in source passages [S#].",
      guidance,
      "STRICT RULES:",
      "1. STRICT LANGUAGE RULE: Write 100% of questions, options, and explanations in ENGLISH. NEVER translate into Vietnamese.",
      "2. Every question MUST have exactly 4 choices (`options`), with exactly 1 correct answer (`correctIndex` from 0 to 3).",
      "3. Ground every question, answer, and `explanation` 100% in [S#] and set `sourceId` to N (do NOT write '[S#]' inside strings).",
      examExtra,
      "5. Distractors must be plausible yet unambiguously wrong according to the source or standard English grammar.",
    ].join("\n");
  }

  return [
    "Bạn là giảng viên biên soạn đề thi trắc nghiệm bám sát 100% tài liệu học tập [S#].",
    guidance,
    "QUY TẮC BẮT BUỘC:",
    "1. QUY TẮC NGÔN NGỮ: Viết 100% bằng TIẾNG VIỆT (giữ nguyên thuật ngữ chuyên ngành hoặc đoạn trích tiếng Anh nếu có trong bài).",
    "2. Mỗi câu hỏi có ĐÚNG 4 phương án lựa chọn (`options`), chỉ có 1 đáp án đúng (`correctIndex` từ 0 đến 3).",
    "3. Nội dung câu hỏi, đáp án đúng và lời giải thích (`explanation`) phải bám sát 100% các đoạn [S#], kèm `sourceId` là số N của đoạn [SN] (không viết ký hiệu [S#] vào chuỗi).",
    "4. Các phương án nhiễu phải hợp lý nhưng sai rõ ràng theo tài liệu. Tuyệt đối không hỏi các câu hình thức về tiêu đề hay hướng dẫn làm bài.",
  ].join("\n");
}

const cleanCite = (s: string) => s.replace(/(?:theo\s+|đoạn\s+)?\[S\d+\]\s*/gi, "").trim();

export function quizCacheKey(count: number, difficulty: QuizDifficulty): string {
  return `quiz:${count}:${difficulty}`;
}

export async function getOrGenerateQuiz(
  deps: QuizDeps,
  input: { userId: string; documentId: string; count: number; difficulty: QuizDifficulty; force?: boolean },
): Promise<{ artifact: QuizArtifact; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  const key = quizCacheKey(input.count, input.difficulty);
  if (!input.force) {
    const existing = await deps.repo.getArtifact<QuizArtifact>(input.userId, input.documentId, key);
    if (existing) {
      return { artifact: existing, cached: true };
    }
  }

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  if (units.length === 0) throw new Error("document_not_ready");

  const profile = analyzeDocumentProfile(doc.title, units);
  const { blocks, resolve } = buildUnitSources(units);
  const raw = await deps.llm.generateJson(
    {
      system: buildQuizSystemPrompt(profile),
      prompt:
        profile.language === "en"
          ? [
              `QUESTION COUNT: ${input.count}`,
              `DIFFICULTY: ${EN_DIFFICULTY_LABELS[input.difficulty]}`,
              "",
              `SOURCE PASSAGES:\n${blocks}`,
            ].join("\n")
          : [
              `SỐ CÂU: ${input.count}`,
              `ĐỘ KHÓ: ${QUIZ_DIFFICULTY_LABELS[input.difficulty]}`,
              "",
              `ĐOẠN TRÍCH:\n${blocks}`,
            ].join("\n"),
      temperature: 0.3,
      maxOutputTokens: 3072,
    },
    QuizLlmSchema,
  );

  const questions: QuizQuestion[] = raw.questions.slice(0, input.count).map((q, idx) => ({
    id: idx + 1,
    question: cleanCite(q.question),
    options: [q.options[0], q.options[1], q.options[2], q.options[3]] as [string, string, string, string],
    correctIndex: q.correctIndex,
    explanation: cleanCite(q.explanation),
    source: resolve(q.sourceId, `${q.question} ${q.options[q.correctIndex]} ${q.explanation}`),
  }));

  const artifact: QuizArtifact = {
    count: questions.length,
    difficulty: input.difficulty,
    questions,
    generatedAt: new Date().toISOString(),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, key, artifact);
  return { artifact, cached: false };
}
