import { z } from "zod";
import type { Source } from "@/features/chat/citations";

export const GlossaryLlmSchema = z.object({
  terms: z
    .array(
      z.object({
        term: z.string().min(1),
        translation: z.string().min(1),
        definition: z.string().min(1),
        sourceId: z.number().int().min(1),
      }),
    )
    .min(1),
});

export interface GlossaryTerm {
  term: string;
  translation: string;
  definition: string;
  source: Source;
}

export interface GlossaryArtifact {
  terms: GlossaryTerm[];
  generatedAt: string;
}

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

/** Case- and diacritic-insensitive search across term, bilingual translation, and definition. */
export function filterGlossaryTerms(terms: GlossaryTerm[], query: string): GlossaryTerm[] {
  const q = fold(query);
  if (!q) return terms;
  return terms.filter((t) => fold(`${t.term} ${t.translation} ${t.definition}`).includes(q));
}

