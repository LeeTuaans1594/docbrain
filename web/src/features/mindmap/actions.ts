"use server";

import { getDeps } from "@/server/container";
import { formatAiActionError } from "@/server/ai-error";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import type { MindmapArtifact } from "./schema";
import { getOrGenerateMindmap } from "./service";

export type MindmapResult =
  | { ok: true; artifact: MindmapArtifact; cached: boolean }
  | { ok: false; error: string };

const ERRORS: Record<string, string> = {
  not_found: "Không tìm thấy tài liệu.",
  document_not_ready: "Tài liệu chưa xử lý xong, hãy đợi một chút.",
};

export async function generateMindmapAction(input: {
  documentId: string;
  force?: boolean;
}): Promise<MindmapResult> {
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const res = await getOrGenerateMindmap(deps, {
      userId: user.id,
      documentId: input.documentId,
      force: Boolean(input.force),
    });
    return { ok: true, artifact: res.artifact, cached: res.cached };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "mindmap.failed", { code });
    return { ok: false, error: formatAiActionError(err, "AI gặp lỗi khi tạo sơ đồ tư duy, hãy thử lại.", ERRORS) };
  }
}

