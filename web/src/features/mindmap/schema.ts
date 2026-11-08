import { z } from "zod";
import type { Source } from "@/features/chat/citations";

export const MindmapLlmSchema = z.object({
  rootTitle: z.string().min(1),
  branches: z
    .array(
      z.object({
        title: z.string().min(1),
        summary: z.string().min(1),
        sourceId: z.number().int().min(1),
        children: z
          .array(
            z.object({
              label: z.string().min(1),
              sourceId: z.number().int().min(1),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

export interface MindmapLeaf {
  id: string;
  label: string;
  source: Source;
}

export interface MindmapBranch {
  id: string;
  title: string;
  summary: string;
  source: Source;
  children: MindmapLeaf[];
}

export interface MindmapArtifact {
  rootTitle: string;
  branches: MindmapBranch[];
  generatedAt: string;
}

