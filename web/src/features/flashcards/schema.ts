import { z } from "zod";
import type { Source } from "@/features/chat/citations";

export const FlashcardQualitySchema = z.union([
  z.literal(1),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export type FlashcardQuality = z.infer<typeof FlashcardQualitySchema>;

export const FLASHCARD_QUALITY_META: {
  quality: FlashcardQuality;
  label: string;
  hint: string;
  tone: string;
}[] = [
  {
    quality: 1,
    label: "Quên",
    hint: "Ôn lại ngay",
    tone: "border-rose-500/35 bg-rose-500/10 text-rose-800 hover:bg-rose-500/18 dark:text-rose-200",
  },
  {
    quality: 3,
    label: "Khó",
    hint: "Nhớ mang máng",
    tone: "border-amber-500/35 bg-amber-500/10 text-amber-900 hover:bg-amber-500/18 dark:text-amber-200",
  },
  {
    quality: 4,
    label: "Nhớ",
    hint: "Trả lời đúng",
    tone: "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/18 dark:text-emerald-200",
  },
  {
    quality: 5,
    label: "Rất dễ",
    hint: "Thuộc lòng",
    tone: "border-primary/35 bg-primary/10 text-primary hover:bg-primary/18",
  },
];

export const FlashcardLlmSchema = z.object({
  cards: z
    .array(
      z.object({
        front: z.string().min(1),
        back: z.string().min(1),
        sourceId: z.number().int().min(1),
      }),
    )
    .min(1),
});

export interface FlashcardItem {
  id: number;
  front: string;
  back: string;
  source: Source;
  reps: number;
  intervalDays: number;
  easeFactor: number;
  dueAt: string;
  lastReviewedAt?: string;
}

export interface FlashcardArtifact {
  cards: FlashcardItem[];
  generatedAt: string;
}

const DAY_MS = 86_400_000;

/**
 * SuperMemo-2 (SM-2) spaced repetition update (Wozniak, 1990).
 * Quality: 1 = blackout/forgot, 3 = hard, 4 = good, 5 = easy.
 */
export function sm2Review(
  card: FlashcardItem,
  quality: FlashcardQuality,
  now: Date = new Date(),
): FlashcardItem {
  const diff = 5 - quality;
  const nextEf = Math.max(
    1.3,
    Number((card.easeFactor + (0.1 - diff * (0.08 + diff * 0.02))).toFixed(2)),
  );

  if (quality < 3) {
    return {
      ...card,
      reps: 0,
      intervalDays: 0,
      easeFactor: nextEf,
      dueAt: now.toISOString(),
      lastReviewedAt: now.toISOString(),
    };
  }

  let intervalDays: number;
  if (card.reps === 0) intervalDays = 1;
  else if (card.reps === 1) intervalDays = 6;
  else intervalDays = Math.max(1, Math.round(card.intervalDays * nextEf));

  return {
    ...card,
    reps: card.reps + 1,
    intervalDays,
    easeFactor: nextEf,
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS).toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

function escapeCsvCell(val: string): string {
  const clean = val.replace(/\r?\n/g, " ").trim();
  if (/[",]/.test(clean)) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

/**
 * Exports flashcards as UTF-8 CSV with BOM (`\uFEFF`) compatible with Anki and Excel.
 */
export function cardsToAnkiCsv(cards: FlashcardItem[], docTitle = "DocBrain"): string {
  const header = "Front,Back,Source,Document,IntervalDays,NextReview";
  const rows = cards.map((c) =>
    [
      escapeCsvCell(c.front),
      escapeCsvCell(`${c.back} (${c.source.label})`),
      escapeCsvCell(c.source.label),
      escapeCsvCell(docTitle),
      String(c.intervalDays),
      escapeCsvCell(c.dueAt.slice(0, 10)),
    ].join(","),
  );
  return `\uFEFF${[header, ...rows].join("\r\n")}\r\n`;
}

