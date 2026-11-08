"use server";

import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { FlashcardQualitySchema, type FlashcardArtifact, type FlashcardQuality } from "./schema";
import { getOrGenerateFlashcards, reviewFlashcard } from "./service";

export type FlashcardActionResult =
  | { ok: true; artifact: FlashcardArtifact; cached: boolean }
  | { ok: false; error: string };

const ERRORS: Record<string, string> = {
  not_found: "Không tìm thấy tài liệu hoặc bộ thẻ.",
  document_not_ready: "Tài liệu chưa xử lý xong, hãy đợi một chút.",
  invalid_input: "Tham số đánh giá thẻ không hợp lệ.",
};

export async function generateFlashcardsAction(input: {
  documentId: string;
  force?: boolean;
}): Promise<FlashcardActionResult> {
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const res = await getOrGenerateFlashcards(deps, {
      userId: user.id,
      documentId: input.documentId,
      force: Boolean(input.force),
    });
    return { ok: true, artifact: res.artifact, cached: res.cached };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "flashcards.failed", { code });
    return { ok: false, error: ERRORS[code] ?? "AI gặp lỗi khi tạo Flashcard, hãy thử lại." };
  }
}

export async function reviewFlashcardAction(input: {
  documentId: string;
  cardId: number;
  quality: FlashcardQuality;
}): Promise<FlashcardActionResult> {
  const parsed = FlashcardQualitySchema.safeParse(input.quality);
  if (!parsed.success) return { ok: false, error: ERRORS.invalid_input };
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const artifact = await reviewFlashcard(deps, {
      userId: user.id,
      documentId: input.documentId,
      cardId: input.cardId,
      quality: parsed.data,
    });
    return { ok: true, artifact, cached: true };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    return { ok: false, error: ERRORS[code] ?? "Không thể lưu kết quả ôn tập." };
  }
}
