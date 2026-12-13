import { z } from "zod";

export const CompareLlmSchema = z.object({
  summary: z.string().min(1),
  rows: z
    .array(
      z.object({
        dimension: z.string().min(1),
        cells: z.array(
          z.object({
            docIndex: z.number().int().min(1),
            content: z.string().min(1),
            unitIndex: z.number().int().min(0),
          }),
        ),
      }),
    )
    .min(1)
    .max(8),
});

export interface ComparisonCell {
  documentId: string;
  content: string;
  unitIndex: number; // 0 means not mentioned
}

export interface ComparisonRow {
  dimension: string;
  cells: ComparisonCell[];
}

export interface ComparisonMatrix {
  summary: string;
  documents: { id: string; title: string; kind: string }[];
  rows: ComparisonRow[];
  generatedAt: string;
}

