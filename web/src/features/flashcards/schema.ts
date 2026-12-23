import { z } from "zod";
import type { Source } from "@/features/chat/citations";

export const FlashcardQualitySchema = z.union([
  z.literal(1),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export type FlashcardQuality = z.infer<typeof FlashcardQualitySchema>;

export type FlashcardScheduleMode = "standard" | "sprint";

export const FLASHCARD_QUALITY_META: {
  quality: FlashcardQuality;
  keyHint: string;
  label: string;
  hint: string;
  sprintHint: string;
  tone: string;
}[] = [
  {
    quality: 1,
    keyHint: "1",
    label: "Quên",
    hint: "Ôn lại ngay",
    sprintHint: "10 phút",
    tone: "border-rose-500/35 bg-rose-500/10 text-rose-800 hover:bg-rose-500/18 dark:text-rose-200",
  },
  {
    quality: 3,
    keyHint: "2",
    label: "Khó",
    hint: "1 ngày",
    sprintHint: "1 giờ",
    tone: "border-amber-500/35 bg-amber-500/10 text-amber-900 hover:bg-amber-500/18 dark:text-amber-200",
  },
  {
    quality: 4,
    keyHint: "3",
    label: "Nhớ",
    hint: "1–6 ngày",
    sprintHint: "6 giờ",
    tone: "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/18 dark:text-emerald-200",
  },
  {
    quality: 5,
    keyHint: "4",
    label: "Rất dễ",
    hint: "Giãn dài",
    sprintHint: "1 ngày",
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

const MIN_MS = 60_000;

/**
 * Dual-mode active recall scheduler:
 * - `standard`: Classic SM-2 long-term retention across the semester (1d -> 6d -> EF * prev).
 * - `sprint`: 48-hour Exam Sprint mode tailored for pre-exam cramming (10m -> 1h -> 6h -> 24h).
 */
export function reviewFlashcardSchedule(
  card: FlashcardItem,
  quality: FlashcardQuality,
  now: Date = new Date(),
  mode: FlashcardScheduleMode = "standard",
): FlashcardItem {
  if (mode !== "sprint") {
    return sm2Review(card, quality, now);
  }
  const sprintMinutes = quality === 1 ? 10 : quality === 3 ? 60 : quality === 4 ? 360 : 1_440;
  // Keep long-term SM-2 `reps`, `intervalDays`, and `easeFactor` intact so pre-exam cramming never pollutes semester schedules
  return {
    ...card,
    dueAt: new Date(now.getTime() + sprintMinutes * MIN_MS).toISOString(),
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

