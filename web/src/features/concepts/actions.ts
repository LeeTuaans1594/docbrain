"use server";

import { z } from "zod";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { evaluateFeynmanExplanation, getOrGenerateConcepts, setConceptMasteryStatus } from "./service";
import type { ConceptsArtifact, FeynmanResult } from "./schema";

const LoadSchema = z.object({
  documentId: z.string().min(1),
  force: z.boolean().optional(),
});

const StatusSchema = z.object({
  documentId: z.string().min(1),
  conceptId: z.number().int().min(1),
  status: z.enum(["untested", "weak", "mastered"]),
});

export type ConceptsActionResult =
  | { ok: true; artifact: ConceptsArtifact; cached: boolean }
  | { ok: false; error: string };

export async function loadConceptsAction(
  input: z.input<typeof LoadSchema>,
): Promise<ConceptsActionResult> {
  const parsed = LoadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Yêu cầu không hợp lệ." };
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const res = await getOrGenerateConcepts(deps, {
      userId: user.id,
      documentId: parsed.data.documentId,
      force: parsed.data.force,
    });
    return { ok: true, artifact: res.artifact, cached: res.cached };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "concepts.load_failed", { code });
    if (code === "not_found") return { ok: false, error: "Không tìm thấy tài liệu." };
    if (code === "document_not_ready") return { ok: false, error: "Tài liệu chưa sẵn sàng." };
    return { ok: false, error: "Không thể trích xuất khái niệm cốt lõi lúc này, hãy thử lại." };
  }
}

export async function setConceptStatusAction(
  input: z.input<typeof StatusSchema>,
): Promise<{ ok: true; artifact: ConceptsArtifact } | { ok: false; error: string }> {
  const parsed = StatusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dữ liệu không hợp lệ." };
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const artifact = await setConceptMasteryStatus(deps, {
      userId: user.id,
      documentId: parsed.data.documentId,
      conceptId: parsed.data.conceptId,
      status: parsed.data.status,
    });
    return { ok: true, artifact };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "concepts.status_failed", { code });
    return { ok: false, error: "Không thể cập nhật trạng thái nắm vững." };
  }
}

const FeynmanSchema = z.object({
  documentId: z.string().min(1),
  conceptId: z.number().int().min(1),
  explanation: z.string().trim().min(10, "Hãy viết ít nhất 10 ký tự để AI đánh giá.").max(2000),
});

export async function evaluateFeynmanAction(
  input: z.input<typeof FeynmanSchema>,
): Promise<{ ok: true; artifact: ConceptsArtifact; result: FeynmanResult } | { ok: false; error: string }> {
  const parsed = FeynmanSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Nội dung chưa hợp lệ." };
  }
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const res = await evaluateFeynmanExplanation(deps, {
      userId: user.id,
      documentId: parsed.data.documentId,
      conceptId: parsed.data.conceptId,
      explanation: parsed.data.explanation,
    });
    return { ok: true, artifact: res.artifact, result: res.result };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "concepts.feynman_failed", { code });
    return { ok: false, error: "AI chưa thể chấm bài lúc này, hãy thử lại." };
  }
}

