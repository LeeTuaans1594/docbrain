import { z } from "zod";
import type { Source } from "@/features/chat/citations";
import type { NliVerdict } from "@/server/ports/nli";

export const SummaryLevelSchema = z.enum(["brief", "section", "detailed"]);
export type SummaryLevel = z.infer<typeof SummaryLevelSchema>;

export const SUMMARY_LEVEL_LABELS: Record<SummaryLevel, { title: string; subtitle: string }> = {
  brief: { title: "30 giây", subtitle: "Nắm ý cốt lõi nhanh nhất" },
  section: { title: "Theo chương/trang", subtitle: "Tóm tắt lần lượt từng phần" },
  detailed: { title: "Chi tiết", subtitle: "Định nghĩa, công thức & luận điểm" },
};

export const SummaryLlmSchema = z.object({
  overview: z.string().min(1),
  bullets: z
    .array(
      z.object({
        heading: z.string().min(1),
        body: z.string().min(1),
        sourceId: z.number().int().min(1),
      }),
    )
    .min(1),
});

export interface SummaryBullet {
  heading: string;
  body: string;
  source: Source;
  verdict?: NliVerdict;
}

export interface SummaryArtifact {
  level: SummaryLevel;
  overview: string;
  bullets: SummaryBullet[];
  generatedAt: string;
}

