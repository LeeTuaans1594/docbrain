import "server-only";
import { z } from "zod";
import { chunkUnits } from "./chunker";
import { LIMITS, type DocumentRecord } from "./types";
import { getOrClassifyDocument } from "@/features/classification/service";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import type { SessionUser } from "@/server/dal/session";

export interface Deps {
  repo: DocumentRepo;
  llm: LlmPort;
}

export const documentId = z.uuid();

export const createDocumentInput = z.object({
  title: z.string().trim().min(1).max(200),
  kind: z.enum(["pdf", "docx"]),
  sizeBytes: z.number().int().positive().max(LIMITS.maxFileBytes),
  unitCount: z.number().int().positive().max(LIMITS.maxUnits),
});

export const batchInput = z
  .object({
    units: z
      .array(
        z.object({
          index: z.number().int().positive().max(LIMITS.maxUnits),
          label: z.string().max(300),
          text: z
            .string()
            .max(LIMITS.maxBatchChars)
            .transform((s) => s.normalize("NFC")),
        }),
      )
      .min(1)
      .max(LIMITS.unitsPerBatch),
    final: z.boolean(),
  })
  .refine((b) => b.units.reduce((s, u) => s + u.text.length, 0) <= LIMITS.maxBatchChars, {
    message: "batch_too_large",
  });

export type BatchInput = z.infer<typeof batchInput>;

const EMBED_GROUP = 50;

export class NotFoundError extends Error {
  constructor() {
    super("not_found");
  }
}

/** Client-correctable input problem → HTTP 400. */
export class ValidationError extends Error {}

export async function createDocument(deps: Deps, user: SessionUser, raw: unknown): Promise<DocumentRecord> {
  const parsed = createDocumentInput.safeParse(raw);
  if (!parsed.success) throw new ValidationError("invalid_input");
  const doc = await deps.repo.create({ ...parsed.data, userId: user.id });
  return (await deps.repo.update(user.id, doc.id, { status: "parsing" })) ?? doc;
}

/**
 * Ingest one batch of parsed units: store units → chunk → embed → upsert.
 * Idempotent: re-sending the same units replaces their chunks (same keys).
 */
export async function ingestBatch(
  deps: Deps,
  user: SessionUser,
  docId: string,
  input: BatchInput,
): Promise<DocumentRecord> {
  const doc = await deps.repo.get(user.id, docId);
  if (!doc) throw new NotFoundError();
  if (input.units.some((u) => u.index > doc.unitCount)) throw new ValidationError("unit_out_of_range");

  try {
    await deps.repo.update(user.id, docId, { status: "embedding", error: undefined });
    const unitsReceived = await deps.repo.upsertUnits(user.id, docId, input.units);
    const chunks = await chunkUnits(input.units, { documentId: docId, userId: user.id });

    for (let i = 0; i < chunks.length; i += EMBED_GROUP) {
      const group = chunks.slice(i, i + EMBED_GROUP);
      const vectors = await deps.llm.embed(
        group.map((c) => c.content),
        "document",
      );
      group.forEach((c, j) => (c.embedding = vectors[j]));
    }
    // Remove stale chunks of these units (batch grouping may have changed), then insert.
    await deps.repo.deleteChunksForUnits(
      user.id,
      docId,
      input.units.map((u) => u.index),
    );
    await deps.repo.upsertChunks(chunks);

    const counts = await deps.repo.countChunks(user.id, docId);
    const done = input.final && unitsReceived >= doc.unitCount;
    const updated = await deps.repo.update(user.id, docId, {
      status: done ? "ready" : "embedding",
      progress: { unitsReceived, chunksTotal: counts.total, chunksEmbedded: counts.embedded },
    });
    if (done) {
      await getOrClassifyDocument(deps.repo, user.id, docId, deps.llm).catch(() => null);
    }
    return updated!;
  } catch (err) {
    await markFailed(deps, user, docId, err instanceof Error ? err.message : "unknown_error");
    throw err;
  }
}

export async function markFailed(deps: Deps, user: SessionUser, docId: string, code: string) {
  await deps.repo.update(user.id, docId, { status: "failed", error: code.slice(0, 200) });
}
