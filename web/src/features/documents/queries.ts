import "server-only";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";

/** Read helpers for Server Components (always scoped to the current user). */
export async function listMyDocuments() {
  const user = await requireUser();
  return (await getDeps()).repo.list(user.id);
}

export async function getMyDocument(id: string) {
  const user = await requireUser();
  const { repo } = (await getDeps());
  const doc = await repo.get(user.id, id);
  if (!doc) return null;
  const units = await repo.getUnits(user.id, id);
  return { doc, units };
}

