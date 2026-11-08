import "server-only";
import { z } from "zod";
import type { Deps } from "@/features/documents/service";
import { NotFoundError, ValidationError } from "@/features/documents/service";
import type { SessionUser } from "@/server/dal/session";
import { buildQaPrompt, NOT_FOUND, QA_SYSTEM } from "./prompts";
import { makeSnippet, unitLabel, type Source } from "./citations";

export const askInput = z.object({ question: z.string().trim().min(2).max(1000) });
export const TOP_K = 6;

export interface PreparedAnswer {
  sources: Source[];
  stream: AsyncIterable<string>;
}

async function* single(text: string) {
  yield text;
}

/**
 * F05 RAG: embed question → hybrid search in this user's document → grounded generation.
 * Returns sources first so the UI can render citation chips while text streams.
 */
export async function prepareAnswer(
  deps: Deps,
  user: SessionUser,
  documentId: string,
  raw: unknown,
): Promise<PreparedAnswer> {
  const parsed = askInput.safeParse(raw);
  if (!parsed.success) throw new ValidationError("invalid_question");
  const { question } = parsed.data;

  const doc = await deps.repo.get(user.id, documentId);
  if (!doc) throw new NotFoundError();
  if (doc.status !== "ready") throw new ValidationError("document_not_ready");

  const [qvec] = await deps.llm.embed([question], "query");
  const hits = await deps.repo.searchChunks(user.id, documentId, question, qvec, TOP_K);
  if (hits.length === 0) return { sources: [], stream: single(NOT_FOUND) };

  const sources: Source[] = hits.map((h, i) => ({
    sid: i + 1,
    unitStart: h.unitStart,
    unitEnd: h.unitEnd,
    label: unitLabel(doc.kind, h.unitStart, h.unitEnd),
    snippet: makeSnippet(h.content),
  }));
  const prompt = buildQaPrompt(
    question,
    hits.map((h, i) => ({ sid: i + 1, label: sources[i].label, content: h.content })),
  );
  return { sources, stream: deps.llm.streamText({ system: QA_SYSTEM, prompt, temperature: 0.2 }) };
}

