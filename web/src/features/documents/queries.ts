import "server-only";
import { cache } from "react";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { getOrClassifyDocument, listClassifiedDocuments } from "@/features/classification/service";
import type { DocumentClassification } from "@/features/classification/classifier";

/** Read helpers for Server Components (request-deduplicated via React cache(), always scoped to current user). */
export const listMyDocuments = cache(async () => {
  const user = await requireUser();
  return (await getDeps()).repo.list(user.id);
});

export const listMyDocumentsWithClassification = cache(async () => {
  const user = await requireUser();
  const deps = await getDeps();
  return listClassifiedDocuments(deps.repo, user.id, deps.llm);
});

export const getMyDocument = cache(async (id: string) => {
  const user = await requireUser();
  const deps = await getDeps();
  const doc = await deps.repo.get(user.id, id);
  if (!doc) return null;
  const units = await deps.repo.getUnits(user.id, id);
  let classification: DocumentClassification | null = null;
  if (doc.status === "ready") {
    try {
      classification = await getOrClassifyDocument(deps.repo, user.id, id, deps.llm);
    } catch {
      classification = null;
    }
  }
  return { doc, units, classification };
});
