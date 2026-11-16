import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { ParsedUnit } from "@/features/documents/types";
import type { LlmPort } from "@/server/ports/llm";
import type { NliPort } from "@/server/ports/nli";
import { buildUnitSources } from "@/features/study/sources";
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
  nli?: NliPort;
}

const SYSTEM_PROMPT = [
  "Bạn là giảng viên biên soạn đề thi trắc nghiệm từ tài liệu học tập [S#].",
  "QUY TẮC:",
  "1. Mỗi câu hỏi có ĐÚNG 4 phương án lựa chọn (`options`), chỉ có 1 đáp án đúng (`correctIndex` từ 0 đến 3).",
  "2. Nội dung câu hỏi, đáp án đúng và lời giải thích (`explanation`) phải bám sát 100% các đoạn [S#] được cung cấp, kèm `sourceId` là số N của đoạn [SN] (không viết ký hiệu [S#] vào trong `question` hay `explanation`).",
  "3. Các phương án nhiễu phải hợp lý nhưng sai rõ ràng theo tài liệu.",
  "4. Viết bằng ngôn ngữ chính của tài liệu (tiếng Việt hoặc tiếng Anh).",
].join("\n");

const cleanCite = (s: string) => s.replace(/(?:theo\s+|đoạn\s+)?\[S\d+\]\s*/gi, "").trim();

export function quizCacheKey(count: number, difficulty: QuizDifficulty): string {
  return `quiz:${count}:${difficulty}`;
}

async function attachQuestionVerdicts(
  nli: NliPort | undefined,
  units: ParsedUnit[],
  questions: QuizQuestion[],
): Promise<QuizQuestion[]> {
  if (!nli || questions.length === 0) return questions;
  const byIdx = new Map(units.map((u) => [u.index, u.text]));
  const verdicts = await nli.verify(
    questions.map((q) => ({
      premise: byIdx.get(q.source.unitStart) ?? q.source.snippet,
      hypothesis: `${q.options[q.correctIndex]}. ${q.explanation}`,
    })),
  );
  return questions.map((q, i) => ({
    ...q,
    verdict: verdicts[i] ?? { label: "unverified", confidence: 0 },
  }));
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
      if (deps.nli && existing.questions.some((q) => !q.verdict)) {
        const units = await deps.repo.getUnits(input.userId, input.documentId);
        const enriched: QuizArtifact = {
          ...existing,
          questions: await attachQuestionVerdicts(deps.nli, units, existing.questions),
        };
        await deps.repo.saveArtifact(input.userId, input.documentId, key, enriched);
        return { artifact: enriched, cached: true };
      }
      return { artifact: existing, cached: true };
    }
  }

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  if (units.length === 0) throw new Error("document_not_ready");

  const { blocks, resolve } = buildUnitSources(units);
  const raw = await deps.llm.generateJson(
    {
      system: SYSTEM_PROMPT,
      prompt: [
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

  const initialQuestions: QuizQuestion[] = raw.questions.slice(0, input.count).map((q, idx) => ({
    id: idx + 1,
    question: cleanCite(q.question),
    options: [q.options[0], q.options[1], q.options[2], q.options[3]] as [string, string, string, string],
    correctIndex: q.correctIndex,
    explanation: cleanCite(q.explanation),
    source: resolve(q.sourceId, `${q.question} ${q.options[q.correctIndex]} ${q.explanation}`),
  }));

  const questions = await attachQuestionVerdicts(deps.nli, units, initialQuestions);

  const artifact: QuizArtifact = {
    count: questions.length,
    difficulty: input.difficulty,
    questions,
    generatedAt: new Date().toISOString(),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, key, artifact);
  return { artifact, cached: false };
}
