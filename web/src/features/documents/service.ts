import "server-only";
import { z } from "zod";
import { sha256Hex } from "@/lib/hash";
import { statusOf } from "@/server/retry";
import { log } from "@/server/logger";
import { chunkUnits } from "./chunker";
import { LIMITS, type DocumentRecord, type ExtractedExamBank } from "./types";
import { extractExamBankFromPlainUnits } from "./parsing/exam-parser";
import { getOrClassifyDocument } from "@/features/classification/service";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import type { SessionUser } from "@/server/dal/session";

export const EXAM_BANK_ARTIFACT_KEY = "exam_bank";
export const CONTENT_HASH_ARTIFACT_KEY = "content_hash";
export const SOURCE_FORMAT_ARTIFACT_KEY = "source_format";

const REUSABLE_ARTIFACT_PREFIXES = ["classification", "summary", "concepts", "exam_solved", "mindmap"];

export interface Deps {
  repo: DocumentRepo;
  llm: LlmPort;
}

export const documentId = z.uuid();

export const createDocumentInput = z.object({
  title: z.string().trim().min(1).max(200),
  kind: z.enum(["pdf", "docx"]),
  sourceFormat: z.enum(["pdf", "docx", "pptx", "md", "txt"]).optional(),
  sizeBytes: z.number().int().positive().max(LIMITS.maxFileBytes),
  unitCount: z.number().int().positive().max(LIMITS.maxUnits),
});

const examBankSchema = z.object({
  mcqs: z.array(
    z.object({
      id: z.number().int().positive(),
      questionNumber: z.number().int().nonnegative(),
      displayLabel: z.string().max(160),
      section: z.string().max(260).optional(),
      unitIndex: z.number().int().positive(),
      question: z.string().max(4000),
      options: z.array(z.string().max(1500)).min(2).max(8),
      sourceCorrectIndices: z.array(z.number().int().nonnegative()).optional(),
      sourceSignal: z
        .enum(["highlight", "color", "underline", "bold", "inline_marker", "answer_key"])
        .optional(),
    }),
  ),
  essays: z.array(
    z.object({
      id: z.number().int().positive(),
      questionNumber: z.number().int().nonnegative(),
      displayLabel: z.string().max(160),
      section: z.string().max(260).optional(),
      unitIndex: z.number().int().positive(),
      prompt: z.string().max(4000),
      points: z.string().max(40).optional(),
    }),
  ),
  answeredCount: z.number().int().nonnegative(),
  unansweredCount: z.number().int().nonnegative(),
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
    examBank: examBankSchema.optional(),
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
  const { sourceFormat, ...dbFields } = parsed.data;
  const doc = await deps.repo.create({ ...dbFields, userId: user.id });
  const fmt = sourceFormat ?? parsed.data.kind;
  return (
    (await deps.repo.update(user.id, doc.id, {
      status: "parsing",
      progress: {
        ...doc.progress,
        artifacts: { ...(doc.progress.artifacts ?? {}), [SOURCE_FORMAT_ARTIFACT_KEY]: fmt },
      },
    })) ?? doc
  );
}

/**
 * Retrieves or lazily extracts the structured exam bank for a ready document.
 */
export async function getOrExtractExamBank(
  repo: DocumentRepo,
  userId: string,
  docId: string,
): Promise<ExtractedExamBank | undefined> {
  const cached = await repo.getArtifact<ExtractedExamBank | null>(userId, docId, EXAM_BANK_ARTIFACT_KEY);
  if (cached && (cached.mcqs?.length || cached.essays?.length)) return cached;
  if (cached === null) {
    // Attempt plain-unit extraction once if never computed
    const units = await repo.getUnits(userId, docId);
    const extracted = extractExamBankFromPlainUnits(units);
    if (extracted) {
      await repo.saveArtifact(userId, docId, EXAM_BANK_ARTIFACT_KEY, extracted).catch(() => undefined);
    }
    return extracted;
  }
  return undefined;
}

/**
 * Ingest one batch of parsed units: store units → chunk → embed (with HTTP 429 FTS-First resilience) → upsert.
 * When final batch completes, persists `exam_bank`, computes `content_hash`, and clones verified cached
 * artifacts across identical uploaded documents in 0 LLM tokens.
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

    let embedRateLimited = false;
    for (let i = 0; i < chunks.length; i += EMBED_GROUP) {
      if (embedRateLimited) break;
      const group = chunks.slice(i, i + EMBED_GROUP);
      try {
        const vectors = await deps.llm.embed(
          group.map((c) => c.content),
          "document",
        );
        group.forEach((c, j) => (c.embedding = vectors[j]));
      } catch (embedErr) {
        // FTS-First Resilience: when Gemini Embedding hits HTTP 429 on Free Tier, store chunks with
        // lexical/FTS search intact so the document becomes 100% ready instead of failing upload.
        if (statusOf(embedErr) === 429) {
          embedRateLimited = true;
          log("warn", "ingest.embed_429_fts_fallback", { docId, chunkCount: chunks.length });
          break;
        }
        throw embedErr;
      }
    }

    await deps.repo.deleteChunksForUnits(
      user.id,
      docId,
      input.units.map((u) => u.index),
    );
    await deps.repo.upsertChunks(chunks);

    const counts = await deps.repo.countChunks(user.id, docId);
    const done = input.final && unitsReceived >= doc.unitCount;

    const existingArtifacts = doc.progress.artifacts ?? {};
    const mergedArtifacts: Record<string, unknown> = {
      ...existingArtifacts,
      ...(embedRateLimited ? { embed_degraded: true } : {}),
      ...(input.examBank ? { [EXAM_BANK_ARTIFACT_KEY]: input.examBank } : {}),
    };

    const updated = await deps.repo.update(user.id, docId, {
      status: done ? "ready" : "embedding",
      progress: {
        unitsReceived,
        chunksTotal: counts.total,
        chunksEmbedded: counts.embedded,
        artifacts: mergedArtifacts,
      },
    });

    if (done) {
      const allUnits = await deps.repo.getUnits(user.id, docId);
      const bank =
        input.examBank ??
        (mergedArtifacts[EXAM_BANK_ARTIFACT_KEY] as ExtractedExamBank | undefined) ??
        extractExamBankFromPlainUnits(allUnits);
      if (bank && !mergedArtifacts[EXAM_BANK_ARTIFACT_KEY]) {
        await deps.repo.saveArtifact(user.id, docId, EXAM_BANK_ARTIFACT_KEY, bank).catch(() => undefined);
      }

      // SHA-256 Content-Hash deduplication: reuse verified study artifacts from an identical ready document
      const normalizedFingerprint = allUnits.map((u) => `${u.label}\n${u.text}`).join("\n---\n");
      const contentHash = await sha256Hex(normalizedFingerprint);
      await deps.repo.saveArtifact(user.id, docId, CONTENT_HASH_ARTIFACT_KEY, contentHash).catch(() => undefined);

      let reusedClassification = false;
      const peers = await deps.repo.list(user.id).catch(() => [] as DocumentRecord[]);
      const donor = peers.find(
        (p) =>
          p.id !== docId &&
          p.status === "ready" &&
          p.progress?.artifacts?.[CONTENT_HASH_ARTIFACT_KEY] === contentHash,
      );
      if (donor?.progress?.artifacts) {
        for (const [k, v] of Object.entries(donor.progress.artifacts)) {
          if (v !== undefined && REUSABLE_ARTIFACT_PREFIXES.some((prefix) => k === prefix || k.startsWith(`${prefix}:`))) {
            await deps.repo.saveArtifact(user.id, docId, k, v).catch(() => undefined);
            if (k === "classification") reusedClassification = true;
          }
        }
      }

      if (!reusedClassification) {
        await getOrClassifyDocument(deps.repo, user.id, docId, deps.llm).catch(() => null);
      }
      return (await deps.repo.get(user.id, docId)) ?? updated!;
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

/**
 * 1-click recovery for `failed` or interrupted documents whose parsed units are already stored in `document_units`:
 * re-chunks stored units, embeds with FTS-First 429 resilience, extracts exam bank, classifies, and marks `ready`.
 */
export async function reprocessStoredDocument(
  deps: Deps,
  user: SessionUser,
  docId: string,
): Promise<DocumentRecord> {
  const doc = await deps.repo.get(user.id, docId);
  if (!doc) throw new NotFoundError();
  const units = await deps.repo.getUnits(user.id, docId);
  if (units.length === 0) {
    throw new ValidationError("no_stored_units");
  }

  // Ensure unitCount matches actual stored units if upload aborted mid-batch
  if (units.length !== doc.unitCount) {
    await deps.repo.update(user.id, docId, { status: "embedding", error: undefined });
  }

  const chunks = await chunkUnits(units, { documentId: docId, userId: user.id });
  let embedRateLimited = false;
  for (let i = 0; i < chunks.length; i += EMBED_GROUP) {
    if (embedRateLimited) break;
    const group = chunks.slice(i, i + EMBED_GROUP);
    try {
      const vectors = await deps.llm.embed(
        group.map((c) => c.content),
        "document",
      );
      group.forEach((c, j) => (c.embedding = vectors[j]));
    } catch (embedErr) {
      if (statusOf(embedErr) === 429) {
        embedRateLimited = true;
        log("warn", "reprocess.embed_429_fts_fallback", { docId, chunkCount: chunks.length });
        break;
      }
      throw embedErr;
    }
  }

  await deps.repo.deleteChunksForUnits(
    user.id,
    docId,
    units.map((u) => u.index),
  );
  await deps.repo.upsertChunks(chunks);

  const counts = await deps.repo.countChunks(user.id, docId);
  const existingArtifacts = doc.progress.artifacts ?? {};
  const inferredPptx =
    !existingArtifacts[SOURCE_FORMAT_ARTIFACT_KEY] && units[0]?.label.startsWith("Slide ")
      ? { [SOURCE_FORMAT_ARTIFACT_KEY]: "pptx" }
      : {};
  const bank =
    (existingArtifacts[EXAM_BANK_ARTIFACT_KEY] as ExtractedExamBank | undefined) ??
    extractExamBankFromPlainUnits(units);

  const normalizedFingerprint = units.map((u) => `${u.label}\n${u.text}`).join("\n---\n");
  const contentHash = await sha256Hex(normalizedFingerprint);

  const mergedArtifacts: Record<string, unknown> = {
    ...existingArtifacts,
    ...inferredPptx,
    [CONTENT_HASH_ARTIFACT_KEY]: contentHash,
    ...(embedRateLimited ? { embed_degraded: true } : {}),
    ...(bank ? { [EXAM_BANK_ARTIFACT_KEY]: bank } : {}),
  };

  const updated = await deps.repo.update(user.id, docId, {
    status: "ready",
    error: undefined,
    progress: {
      unitsReceived: units.length,
      chunksTotal: counts.total,
      chunksEmbedded: counts.embedded,
      artifacts: mergedArtifacts,
    },
  });

  await getOrClassifyDocument(deps.repo, user.id, docId, deps.llm).catch(() => null);
  return (await deps.repo.get(user.id, docId)) ?? updated!;
}
