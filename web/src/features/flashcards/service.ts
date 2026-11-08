import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { buildUnitSources, resolveSource } from "@/features/study/sources";
import {
  FlashcardLlmSchema,
  sm2Review,
  type FlashcardArtifact,
  type FlashcardItem,
  type FlashcardQuality,
} from "./schema";

export interface FlashcardDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

export const FLASHCARD_CACHE_KEY = "flashcards";

const SYSTEM_PROMPT = [
  "Bạn là trợ giảng biên soạn bộ thẻ ghi nhớ (Flashcard) từ tài liệu học tập [S#].",
  "QUY TẮC:",
  "1. Tạo từ 4 đến 6 thẻ (`cards`) bao quát các định nghĩa, công thức, khái niệm hoặc câu hỏi ôn tập quan trọng nhất.",
  "2. `front` là câu hỏi hoặc thuật ngữ ngắn gọn; `back` là câu trả lời/định nghĩa chính xác 100% theo đoạn [S#] kèm `sourceId` là số N của đoạn [SN] (không viết ký hiệu [S#] vào trong chuỗi).",
  "3. Viết bằng ngôn ngữ chính của tài liệu (tiếng Việt hoặc tiếng Anh).",
].join("\n");

const cleanCite = (s: string) => s.replace(/(?:theo\s+|đoạn\s+)?\[S\d+\]\s*/gi, "").trim();

export async function getOrGenerateFlashcards(
  deps: FlashcardDeps,
  input: { userId: string; documentId: string; force?: boolean },
): Promise<{ artifact: FlashcardArtifact; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  if (!input.force) {
    const existing = await deps.repo.getArtifact<FlashcardArtifact>(
      input.userId,
      input.documentId,
      FLASHCARD_CACHE_KEY,
    );
    if (existing) return { artifact: existing, cached: true };
  }

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  if (units.length === 0) throw new Error("document_not_ready");

  const { blocks, sources } = buildUnitSources(units);
  const raw = await deps.llm.generateJson(
    {
      system: SYSTEM_PROMPT,
      prompt: `YÊU CẦU FLASHCARD: Tạo bộ thẻ ôn tập cốt lõi.\n\nĐOẠN TRÍCH:\n${blocks}`,
      temperature: 0.25,
      maxOutputTokens: 2048,
    },
    FlashcardLlmSchema,
  );

  const nowIso = new Date().toISOString();
  const cards: FlashcardItem[] = raw.cards.map((c, idx) => ({
    id: idx + 1,
    front: cleanCite(c.front),
    back: cleanCite(c.back),
    source: resolveSource(sources, c.sourceId),
    reps: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    dueAt: nowIso,
  }));

  const artifact: FlashcardArtifact = {
    cards,
    generatedAt: nowIso,
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, FLASHCARD_CACHE_KEY, artifact);
  return { artifact, cached: false };
}

export async function reviewFlashcard(
  deps: Pick<FlashcardDeps, "repo">,
  input: {
    userId: string;
    documentId: string;
    cardId: number;
    quality: FlashcardQuality;
    now?: Date;
  },
): Promise<FlashcardArtifact> {
  const existing = await deps.repo.getArtifact<FlashcardArtifact>(
    input.userId,
    input.documentId,
    FLASHCARD_CACHE_KEY,
  );
  if (!existing) throw new Error("not_found");

  const updated: FlashcardArtifact = {
    ...existing,
    cards: existing.cards.map((c) =>
      c.id === input.cardId ? sm2Review(c, input.quality, input.now ?? new Date()) : c,
    ),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, FLASHCARD_CACHE_KEY, updated);
  return updated;
}

export interface DueFlashcardEntry {
  documentId: string;
  documentTitle: string;
  card: FlashcardItem;
}

export async function listDueFlashcards(
  deps: Pick<FlashcardDeps, "repo">,
  userId: string,
  now: Date = new Date(),
): Promise<{ due: DueFlashcardEntry[]; totalCards: number }> {
  const docs = await deps.repo.list(userId);
  const due: DueFlashcardEntry[] = [];
  let totalCards = 0;

  for (const doc of docs) {
    if (doc.status !== "ready") continue;
    const art = await deps.repo.getArtifact<FlashcardArtifact>(userId, doc.id, FLASHCARD_CACHE_KEY);
    if (!art) continue;
    for (const card of art.cards) {
      totalCards++;
      if (new Date(card.dueAt).getTime() <= now.getTime()) {
        due.push({
          documentId: doc.id,
          documentTitle: doc.title,
          card,
        });
      }
    }
  }

  return { due, totalCards };
}

