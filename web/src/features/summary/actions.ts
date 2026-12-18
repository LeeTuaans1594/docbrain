"use server";

import { z } from "zod";
import { getDeps } from "@/server/container";
import { formatAiActionError } from "@/server/ai-error";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { SummaryLevelSchema, type SummaryArtifact, type SummaryLevel } from "./schema";
import { getOrGenerateSummary } from "./service";

const RequestSchema = z.object({
  documentId: z.uuid(),
  level: SummaryLevelSchema,
  force: z.boolean().optional(),
});

export type SummaryResult =
  | { ok: true; artifact: SummaryArtifact; cached: boolean }
  | { ok: false; error: string };

const ERRORS: Record<string, string> = {
  not_found: "Không tìm thấy tài liệu.",
  document_not_ready: "Tài liệu chưa xử lý xong, hãy đợi một chút.",
};

export async function generateSummaryAction(input: {
  documentId: string;
  level: SummaryLevel;
  force?: boolean;
}): Promise<SummaryResult> {
  const parsed = RequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Yêu cầu không hợp lệ." };
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const res = await getOrGenerateSummary({ repo: deps.repo, llm: deps.llm }, { userId, ...parsed.data });
    return { ok: true, ...res };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "summary.failed", { code });
    return { ok: false, error: formatAiActionError(err, "AI gặp lỗi khi tóm tắt, hãy thử lại.", ERRORS) };
  }
}
