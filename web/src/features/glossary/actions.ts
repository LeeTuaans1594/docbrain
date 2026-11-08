"use server";

import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import type { GlossaryArtifact } from "./schema";
import { getOrGenerateGlossary } from "./service";

export type GlossaryResult =
  | { ok: true; artifact: GlossaryArtifact; cached: boolean }
  | { ok: false; error: string };

const ERRORS: Record<string, string> = {
  not_found: "Không tìm thấy tài liệu.",
  document_not_ready: "Tài liệu chưa xử lý xong, hãy đợi một chút.",
};

export async function generateGlossaryAction(input: {
  documentId: string;
  force?: boolean;
}): Promise<GlossaryResult> {
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const res = await getOrGenerateGlossary(deps, {
      userId: user.id,
      documentId: input.documentId,
      force: Boolean(input.force),
    });
    return { ok: true, artifact: res.artifact, cached: res.cached };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "glossary.failed", { code });
    return { ok: false, error: ERRORS[code] ?? "AI gặp lỗi khi tạo từ điển thuật ngữ, hãy thử lại." };
  }
}

