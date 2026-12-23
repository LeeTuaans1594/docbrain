"use server";

import { z } from "zod";
import { getDeps } from "@/server/container";
import { formatAiActionError } from "@/server/ai-error";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import {
  EXAM_SOLVED_KEY,
  QUIZ_HISTORY_KEY,
  QuizCountSchema,
  QuizDifficultySchema,
  recordQuizAttempt,
  type QuizArtifact,
  type QuizDifficulty,
  type QuizHistoryArtifact,
  type SolvedExamArtifact,
} from "./schema";
import { getOrGenerateQuiz, getOrSolveUploadedExam } from "./service";
import { CONCEPTS_CACHE_KEY, type ConceptsArtifact } from "@/features/concepts/schema";
import { FLASHCARD_CACHE_KEY } from "@/features/flashcards/service";
import type { FlashcardArtifact } from "@/features/flashcards/schema";

const RequestSchema = z.object({
  documentId: z.uuid(),
  count: QuizCountSchema,
  difficulty: QuizDifficultySchema,
  force: z.boolean().optional(),
  focusUnitIndices: z.array(z.number().int().positive()).max(12).optional(),
});

export type QuizResult =
  | { ok: true; artifact: QuizArtifact; cached: boolean }
  | { ok: false; error: string };

export type SolvedExamResult =
  | { ok: true; artifact: SolvedExamArtifact | null; cached: boolean }
  | { ok: false; error: string };

const ERRORS: Record<string, string> = {
  not_found: "Không tìm thấy tài liệu.",
  document_not_ready: "Tài liệu chưa xử lý xong, hãy đợi một chút.",
};

export async function generateQuizAction(input: {
  documentId: string;
  count: number;
  difficulty: QuizDifficulty;
  force?: boolean;
  focusUnitIndices?: number[];
}): Promise<QuizResult> {
  const parsed = RequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Tham số tạo đề không hợp lệ." };
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const res = await getOrGenerateQuiz({ repo: deps.repo, llm: deps.llm }, { userId, ...parsed.data });
    return { ok: true, ...res };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "quiz.failed", { code });
    return { ok: false, error: formatAiActionError(err, "AI gặp lỗi khi tạo câu hỏi, hãy thử lại.", ERRORS) };
  }
}

export async function solveUploadedExamAction(input: {
  documentId: string;
  batchSize?: number;
  solveAll?: boolean;
  force?: boolean;
}): Promise<SolvedExamResult> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const res = await getOrSolveUploadedExam(
      { repo: deps.repo, llm: deps.llm },
      {
        userId,
        documentId: input.documentId,
        batchSize: input.batchSize,
        solveAll: input.solveAll,
        force: input.force,
      },
    );
    return { ok: true, ...res };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "exam_solve.failed", { code });
    return { ok: false, error: formatAiActionError(err, "AI gặp lỗi khi giải đề, vui lòng thử lại.", ERRORS) };
  }
}

export async function pushMissedQuestionsToFlashcardsAction(input: {
  documentId: string;
  items: {
    front: string;
    back: string;
    unitStart: number;
    label: string;
    snippet: string;
  }[];
}): Promise<{ ok: true; addedCount: number; totalCards: number } | { ok: false; error: string }> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const existing = await deps.repo.getArtifact<FlashcardArtifact>(
      userId,
      input.documentId,
      FLASHCARD_CACHE_KEY,
    );
    const currentCards = existing?.cards ?? [];
    const seenFronts = new Set(currentCards.map((c) => c.front.trim().toLowerCase()));
    const nowIso = new Date().toISOString();
    let nextId = currentCards.reduce((m, c) => Math.max(m, c.id), 0) + 1;
    let addedCount = 0;
    const merged = [...currentCards];

    for (const item of input.items) {
      const norm = item.front.trim().toLowerCase();
      if (!norm || seenFronts.has(norm)) continue;
      seenFronts.add(norm);
      merged.push({
        id: nextId++,
        front: item.front.trim(),
        back: item.back.trim(),
        source: {
          sid: item.unitStart,
          unitStart: item.unitStart,
          unitEnd: item.unitStart,
          label: item.label,
          snippet: item.snippet,
        },
        reps: 0,
        intervalDays: 0,
        easeFactor: 2.5,
        dueAt: nowIso,
      });
      addedCount++;
    }

    const updated: FlashcardArtifact = {
      cards: merged,
      generatedAt: existing?.generatedAt ?? nowIso,
    };
    await deps.repo.saveArtifact(userId, input.documentId, FLASHCARD_CACHE_KEY, updated);
    return { ok: true, addedCount, totalCards: merged.length };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "quiz.push_flashcards_failed", { code });
    return { ok: false, error: "Không thể chuyển câu sai sang thẻ nhớ SM-2." };
  }
}

export async function getQuizHistoryAction(documentId: string): Promise<QuizHistoryArtifact | null> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    return await deps.repo.getArtifact<QuizHistoryArtifact>(userId, documentId, QUIZ_HISTORY_KEY);
  } catch {
    return null;
  }
}

export async function saveQuizAttemptAction(input: {
  documentId: string;
  score: number;
  total: number;
  difficulty: QuizDifficulty;
  wrongUnits: { unitStart: number; label: string; snippet: string }[];
}): Promise<{ ok: true; history: QuizHistoryArtifact } | { ok: false; error: string }> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const existing = await deps.repo.getArtifact<QuizHistoryArtifact>(userId, input.documentId, QUIZ_HISTORY_KEY);
    const updated = recordQuizAttempt(existing, {
      score: input.score,
      total: input.total,
      difficulty: input.difficulty,
      wrongUnits: input.wrongUnits,
    });
    await deps.repo.saveArtifact(userId, input.documentId, QUIZ_HISTORY_KEY, updated);

    // Closed-loop mastery: flag concepts linked to missed quiz units as "weak"
    if (input.wrongUnits.length > 0) {
      const missedSet = new Set(input.wrongUnits.map((w) => w.unitStart));
      const conceptsArt = await deps.repo.getArtifact<ConceptsArtifact>(
        userId,
        input.documentId,
        CONCEPTS_CACHE_KEY,
      );
      if (conceptsArt && Array.isArray(conceptsArt.concepts)) {
        let changed = false;
        const now = new Date().toISOString();
        const synced: ConceptsArtifact = {
          ...conceptsArt,
          concepts: conceptsArt.concepts.map((c) => {
            if (missedSet.has(c.source.unitStart) && c.status !== "weak") {
              changed = true;
              return { ...c, status: "weak", updatedAt: now };
            }
            return c;
          }),
        };
        if (changed) {
          await deps.repo.saveArtifact(userId, input.documentId, CONCEPTS_CACHE_KEY, synced);
        }
      }
    }

    return { ok: true, history: updated };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "quiz.history_failed", { code });
    return { ok: false, error: "Không thể lưu lịch sử làm bài." };
  }
}

export async function overrideSolvedExamAnswerAction(input: {
  documentId: string;
  questionId: number;
  correctIndices: number[];
}): Promise<{ ok: true; artifact: SolvedExamArtifact } | { ok: false; error: string }> {
  try {
    if (!input.correctIndices.length) {
      return { ok: false, error: "Vui lòng chọn ít nhất một đáp án đúng." };
    }
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const existing = await deps.repo.getArtifact<SolvedExamArtifact>(userId, input.documentId, EXAM_SOLVED_KEY);
    if (!existing) {
      return { ok: false, error: "Chưa tìm thấy dữ liệu đề đã giải để cập nhật." };
    }
    const cleanIdx = [...new Set(input.correctIndices)].filter((i) => Number.isInteger(i) && i >= 0).sort((a, b) => a - b);
    const updated: SolvedExamArtifact = {
      ...existing,
      updatedAt: new Date().toISOString(),
      mcqs: existing.mcqs.map((m) =>
        m.id === input.questionId
          ? {
              ...m,
              correctIndices: cleanIdx,
              provenance: "user_verified",
              reviewNote: undefined,
            }
          : m,
      ),
    };
    await deps.repo.saveArtifact(userId, input.documentId, EXAM_SOLVED_KEY, updated);
    return { ok: true, artifact: updated };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "quiz.override_answer_failed", { code });
    return { ok: false, error: "Không thể lưu đáp án vừa chỉnh sửa." };
  }
}
