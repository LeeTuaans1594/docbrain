import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { singleFlight } from "@/server/single-flight";
import { buildUnitSources } from "@/features/study/sources";
import { analyzeDocumentProfile, domainGuidance, type DocumentProfile } from "@/features/study/doc-profile";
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

function buildFlashcardSystemPrompt(profile: DocumentProfile): string {
  const guidance = domainGuidance(profile);
  if (profile.language === "en") {
    return [
      "You are a study assistant creating high-retention Active Recall flashcards strictly from [S#].",
      guidance,
      "STRICT RULES:",
      "1. STRICT LANGUAGE RULE: Write 100% in ENGLISH. NEVER translate into Vietnamese.",
      "2. Create 4 to 6 concise flashcards (`cards`). For English exams (TOEIC/IELTS), test key vocabulary, collocations, grammar rules, or reading comprehension facts.",
      "3. `front` is a crisp question/prompt; `back` is the exact answer grounded in [S#], with `sourceId` = N (no '[S#]' inside strings).",
    ].join("\n");
  }
  return [
    "Bạn là trợ giảng biên soạn bộ thẻ ghi nhớ (Flashcard) từ tài liệu học tập [S#].",
    guidance,
    "QUY TẮC:",
    "1. Viết 100% bằng TIẾNG VIỆT (giữ nguyên thuật ngữ gốc nếu có).",
    "2. Tạo từ 4 đến 6 thẻ (`cards`) bao quát các định nghĩa, công thức, điều khoản, khái niệm quan trọng nhất.",
    "3. `front` là câu hỏi hoặc thuật ngữ ngắn gọn; `back` là câu trả lời/định nghĩa chính xác 100% theo đoạn [S#] kèm `sourceId` là số N của đoạn [SN] (không viết [S#] vào chuỗi).",
  ].join("\n");
}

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

  return singleFlight(`${input.userId}:${input.documentId}:${FLASHCARD_CACHE_KEY}`, async () => {
    const units = await deps.repo.getUnits(input.userId, input.documentId);
    if (units.length === 0) throw new Error("document_not_ready");

    const profile = analyzeDocumentProfile(doc.title, units);
    const { blocks, resolve } = buildUnitSources(units, 18_000);
    const raw = await deps.llm.generateJson(
      {
        system: buildFlashcardSystemPrompt(profile),
        prompt:
          profile.language === "en"
            ? `FLASHCARD REQUEST: Create 4–6 core active-recall flashcards.\n\nSOURCE PASSAGES:\n${blocks}`
            : `YÊU CẦU FLASHCARD: Tạo bộ thẻ ôn tập cốt lõi.\n\nĐOẠN TRÍCH:\n${blocks}`,
        temperature: 0.25,
        maxOutputTokens: 2048,
        tier: "fast",
      },
      FlashcardLlmSchema,
    );

    const nowIso = new Date().toISOString();
    const cards: FlashcardItem[] = raw.cards.map((c, idx) => ({
      id: idx + 1,
      front: cleanCite(c.front),
      back: cleanCite(c.back),
      source: resolve(c.sourceId, `${c.front} ${c.back}`),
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
  });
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
    const art = doc.progress?.artifacts?.[FLASHCARD_CACHE_KEY] as FlashcardArtifact | undefined;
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

