"use server";

import { z } from "zod";
import { getDeps } from "@/server/container";
import { formatAiActionError } from "@/server/ai-error";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { questionLanguage } from "@/features/chat/prompts";
import {
  FlashcardQualitySchema,
  type FlashcardArtifact,
  type FlashcardItem,
  type FlashcardQuality,
  type FlashcardScheduleMode,
} from "./schema";
import { FLASHCARD_CACHE_KEY, getOrGenerateFlashcards, reviewFlashcard } from "./service";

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
    return {
      ok: false,
      error: formatAiActionError(err, "AI gặp lỗi khi tạo Flashcard, hãy thử lại.", ERRORS),
    };
  }
}

export async function reviewFlashcardAction(input: {
  documentId: string;
  cardId: number;
  quality: FlashcardQuality;
  mode?: FlashcardScheduleMode;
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
      mode: input.mode,
    });
    return { ok: true, artifact, cached: true };
  } catch (err) {
    return {
      ok: false,
      error: formatAiActionError(err, "Không thể lưu kết quả ôn tập.", ERRORS),
    };
  }
}

export async function addCustomFlashcardAction(input: {
  documentId: string;
  front: string;
  back: string;
  unitStart?: number;
  label?: string;
}): Promise<FlashcardActionResult> {
  const front = input.front.trim();
  const back = input.back.trim();
  if (front.length < 3 || back.length < 2) {
    return { ok: false, error: "Hãy nhập đầy đủ mặt trước và mặt sau cho thẻ nhớ." };
  }
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const existing = await deps.repo.getArtifact<FlashcardArtifact>(
      user.id,
      input.documentId,
      FLASHCARD_CACHE_KEY,
    );
    const current = existing?.cards ?? [];
    const nowIso = new Date().toISOString();
    const nextId = current.reduce((m, c) => Math.max(m, c.id), 0) + 1;
    const unitIdx = Math.max(1, input.unitStart ?? 1);
    const newCard: FlashcardItem = {
      id: nextId,
      front,
      back,
      source: {
        sid: unitIdx,
        unitStart: unitIdx,
        unitEnd: unitIdx,
        label: input.label?.trim() || `Trang ${unitIdx}`,
        snippet: back.slice(0, 120),
      },
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueAt: nowIso,
    };
    const updated: FlashcardArtifact = {
      cards: [newCard, ...current],
      generatedAt: existing?.generatedAt ?? nowIso,
    };
    await deps.repo.saveArtifact(user.id, input.documentId, FLASHCARD_CACHE_KEY, updated);
    return { ok: true, artifact: updated, cached: false };
  } catch (err) {
    return {
      ok: false,
      error: formatAiActionError(err, "Không thể thêm thẻ nhớ mới.", ERRORS),
    };
  }
}

const SingleCardSchema = z.object({
  front: z.string().min(1),
  back: z.string().min(1),
});

export async function createFlashcardFromSelectionAction(input: {
  documentId: string;
  unitIndex: number;
  unitLabel: string;
  selectedText: string;
}): Promise<{ ok: true; card: FlashcardItem; totalCards: number } | { ok: false; error: string }> {
  const quote = input.selectedText.trim().slice(0, 800);
  if (quote.length < 6) {
    return { ok: false, error: "Đoạn bôi đen quá ngắn để tạo thẻ nhớ." };
  }
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const isEn = questionLanguage(quote) === "English";

    let front = isEn ? `What is the key point in ${input.unitLabel}?` : `Ý cốt lõi cần nhớ tại ${input.unitLabel} là gì?`;
    let back = quote;

    if (deps.llm.name !== "mock") {
      try {
        const gen = await deps.llm.generateJson(
          {
            system: isEn
              ? "Create 1 concise Active Recall flashcard (front = crisp question, back = exact factual answer) strictly in ENGLISH from the selected passage."
              : "Tạo đúng 1 thẻ nhớ Active Recall ngắn gọn (front = câu hỏi kiểm tra 1 ý cụ thể, back = câu trả lời chính xác súc tích) bằng TIẾNG VIỆT từ đoạn trích được chọn.",
            prompt: `[S1] (${input.unitLabel})\n${quote}`,
            temperature: 0.2,
            maxOutputTokens: 400,
            tier: "fast",
          },
          SingleCardSchema,
        );
        front = gen.front.trim();
        back = gen.back.trim();
      } catch {
        // Graceful fallback to direct excerpt card on transient LLM/quota error
      }
    }

    const existing = await deps.repo.getArtifact<FlashcardArtifact>(
      user.id,
      input.documentId,
      FLASHCARD_CACHE_KEY,
    );
    const current = existing?.cards ?? [];
    const nowIso = new Date().toISOString();
    const nextId = current.reduce((m, c) => Math.max(m, c.id), 0) + 1;
    const unitIdx = Math.max(1, input.unitIndex);
    const card: FlashcardItem = {
      id: nextId,
      front,
      back,
      source: {
        sid: unitIdx,
        unitStart: unitIdx,
        unitEnd: unitIdx,
        label: input.unitLabel || `Mục ${unitIdx}`,
        snippet: quote.slice(0, 120),
      },
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueAt: nowIso,
    };
    const updated: FlashcardArtifact = {
      cards: [card, ...current],
      generatedAt: existing?.generatedAt ?? nowIso,
    };
    await deps.repo.saveArtifact(user.id, input.documentId, FLASHCARD_CACHE_KEY, updated);
    return { ok: true, card, totalCards: updated.cards.length };
  } catch (err) {
    return {
      ok: false,
      error: formatAiActionError(err, "Không thể tạo thẻ nhớ từ đoạn chọn.", ERRORS),
    };
  }
}
