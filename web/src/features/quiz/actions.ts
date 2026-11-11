"use server";

import { z } from "zod";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { QuizCountSchema, QuizDifficultySchema, type QuizArtifact, type QuizDifficulty } from "./schema";
import { getOrGenerateQuiz } from "./service";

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
