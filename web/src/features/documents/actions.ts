"use server";

import { revalidatePath } from "next/cache";
import { getDeps } from "@/server/container";
import { AuthError, requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import {
  createDocument,
  documentId,
  markFailed,
  reprocessStoredDocument,
  ValidationError,
} from "./service";
import type { DocumentRecord } from "./types";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Map internal errors to stable, user-safe codes (never leak raw messages). */
function toCode(err: unknown): string {
  if (err instanceof AuthError) return "unauthorized";
  if (err instanceof ValidationError) return err.message;
  log("error", "action_failed", { message: err instanceof Error ? err.message : String(err) });
  return "server_error";
}

export async function createDocumentAction(input: unknown): Promise<ActionResult<DocumentRecord>> {
  try {
    const user = await requireUser();
    return { ok: true, data: await createDocument((await getDeps()), user, input) };
  } catch (err) {
    return { ok: false, error: toCode(err) };
  }
}

export async function deleteDocumentAction(id: unknown): Promise<ActionResult<null>> {
  try {
    const user = await requireUser();
    const parsed = documentId.safeParse(id);
    if (!parsed.success) throw new ValidationError("invalid_input");
    await (await getDeps()).repo.remove(user.id, parsed.data);
    revalidatePath("/app", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toCode(err) };
  }
}

/** Called by the client when ingestion aborts (e.g. network error) so the doc isn't stuck. */
export async function markDocumentFailedAction(id: unknown, code: unknown): Promise<ActionResult<null>> {
  try {
    const user = await requireUser();
    const parsed = documentId.safeParse(id);
    if (!parsed.success) throw new ValidationError("invalid_input");
    await markFailed((await getDeps()), user, parsed.data, typeof code === "string" ? code : "client_aborted");
    revalidatePath("/app", "layout");
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: toCode(err) };
  }
}

/** 1-click recovery for failed documents whose parsed text units are already stored in DB. */
export async function retryDocumentIngestAction(id: unknown): Promise<ActionResult<DocumentRecord>> {
  try {
    const user = await requireUser();
    const parsed = documentId.safeParse(id);
    if (!parsed.success) throw new ValidationError("invalid_input");
    const doc = await reprocessStoredDocument(await getDeps(), user, parsed.data);
    revalidatePath("/app", "layout");
    return { ok: true, data: doc };
  } catch (err) {
    return { ok: false, error: toCode(err) };
  }
}
