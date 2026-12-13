"use server";

import { z } from "zod";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import {
  QUIZ_HISTORY_KEY,
  QuizCountSchema,
  QuizDifficultySchema,
  recordQuizAttempt,
  type QuizArtifact,
  type QuizDifficulty,
  type QuizHistoryArtifact,
} from "./schema";
import { getOrGenerateQuiz } from "./service";
import { CONCEPTS_CACHE_KEY, type ConceptsArtifact } from "@/features/concepts/schema";

const RequestSchema = z.object({
  documentId: z.uuid(),
  count: QuizCountSchema,
  difficulty: QuizDifficultySchema,
  force: z.boolean().optional(),
});

export type QuizResult =
  | { ok: true; artifact: QuizArtifact; cached: boolean }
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
    return { ok: false, error: ERRORS[code] ?? "AI gặp lỗi khi tạo câu hỏi, hãy thử lại." };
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
