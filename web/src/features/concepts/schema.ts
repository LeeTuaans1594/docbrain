import { z } from "zod";
import type { Source } from "@/features/chat/citations";
import type { DocArchetype } from "@/features/study/doc-profile";

export const CONCEPTS_CACHE_KEY = "concepts" as const;

export type ConceptMasteryStatus = "untested" | "weak" | "mastered";

export const ConceptsLlmSchema = z.object({
  summaryLine: z.string().min(1),
  concepts: z
    .array(
      z.object({
        title: z.string().min(1),
        section: z.string().optional(),
        importance: z.enum(["core", "supporting"]),
        takeaway: z.string().min(1),
        detailBullets: z.array(z.string().min(1)).max(8).optional(),
        selfCheckQuestion: z.string().min(1),
        sourceId: z.number().int().min(1),
      }),
    )
    .min(1)
    .max(14),
  keyTerms: z
    .array(
      z.object({
        term: z.string().min(1),
        translation: z.string().optional(),
        definition: z.string().min(1),
      }),
    )
    .max(10)
    .optional(),
});

export const ExamSectionStudyLlmSchema = z.object({
  blocks: z
    .array(
      z.object({
        title: z.string().min(1),
        importance: z.enum(["core", "supporting"]),
        takeaway: z.string().min(1),
        detailBullets: z.array(z.string().min(1)).min(2).max(8),
        selfCheckQuestion: z.string().min(1),
        coveredUids: z.array(z.string().min(1)).min(1),
      }),
    )
    .min(1)
    .max(6),
});

export const FeynmanLlmSchema = z.object({
  score: z.number().int().min(0).max(100),
  strengths: z.array(z.string()).max(4),
  missingGaps: z.array(z.string()).max(4),
  feedback: z.string().min(1),
});

export interface FeynmanResult {
  score: number;
  strengths: string[];
  missingGaps: string[];
  feedback: string;
  evaluatedAt: string;
}

export interface KeyTermInline {
  term: string;
  translation?: string;
  definition: string;
}

export interface ConceptItem {
  id: number;
  title: string;
  section?: string;
  importance: "core" | "supporting";
  takeaway: string;
  /** Concrete bulleted rules, thresholds, steps, formulas, or essay outline points. */
  detailBullets?: string[];
  /** Human-readable question labels covered by this study block (for exam syllabi). */
  coveredQuestions?: string[];
  selfCheckQuestion: string;
  source: Source;
  status: ConceptMasteryStatus;
  updatedAt?: string;
  lastFeynman?: FeynmanResult;
}

export interface ConceptsArtifact {
  version?: number;
  archetype?: DocArchetype;
  summaryLine: string;
  concepts: ConceptItem[];
  coverageStats?: {
    coveredCount: number;
    totalCount: number;
    percentage: number;
  };
  /** Compact inline terminology block (shown only for English or technical documents; replaces bloated standalone Glossary tab). */
  keyTerms?: KeyTermInline[];
  generatedAt: string;
}

export function computeConceptMastery(concepts: ConceptItem[]): {
  total: number;
  mastered: number;
  weak: number;
  untested: number;
  percent: number;
} {
  const total = concepts.length;
  if (total === 0) return { total: 0, mastered: 0, weak: 0, untested: 0, percent: 0 };
  let mastered = 0;
  let weak = 0;
  let untested = 0;
  for (const c of concepts) {
    if (c.status === "mastered") mastered++;
    else if (c.status === "weak") weak++;
    else untested++;
  }
  return {
    total,
    mastered,
    weak,
    untested,
    percent: Math.round((mastered / total) * 100),
  };
}
