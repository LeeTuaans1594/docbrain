"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { type DocumentCategory, type DocumentClassification } from "./classifier";
import { getOrClassifyDocument, setDocumentCategory } from "./service";

const UpdateCategorySchema = z.object({
  documentId: z.uuid(),
  category: z.string().trim().min(1).max(64),
  customLabel: z.string().trim().max(80).optional(),
});

export async function getDocumentClassificationAction(input: { documentId: string }): Promise<
  | {
      ok: true;
      classification: DocumentClassification;
      peerCount: number;
      sameCategoryDocs: { id: string; title: string }[];
    }
  | { ok: false }
> {
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const classification = await getOrClassifyDocument(deps.repo, user.id, input.documentId, deps.llm);
    if (!classification) return { ok: false };

    const sameCategoryDocs: { id: string; title: string }[] = [];
    if (classification.category !== "khac" && !classification.isNoise) {
      const allDocs = await deps.repo.list(user.id);
      const readyDocs = allDocs.filter((d) => d.status === "ready" && d.id !== input.documentId);
      const peerClassifications = await Promise.all(
        readyDocs.map(async (d) => ({
          doc: d,
          cls: await getOrClassifyDocument(deps.repo, user.id, d.id, deps.llm),
        })),
      );
      for (const p of peerClassifications) {
        if (p.cls?.category === classification.category && !p.cls.isNoise) {
          sameCategoryDocs.push({ id: p.doc.id, title: p.doc.title });
        }
      }
    }

    return {
      ok: true,
      classification,
      peerCount: sameCategoryDocs.length + 1,
      sameCategoryDocs,
    };
  } catch {
    return { ok: false };
  }
}

export async function updateDocumentCategoryAction(input: {
  documentId: string;
  category: DocumentCategory;
  customLabel?: string;
}): Promise<{ ok: true; classification: DocumentClassification } | { ok: false; error: string }> {
  const parsed = UpdateCategorySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Nhãn phân loại không hợp lệ." };
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const classification = await setDocumentCategory(
      deps.repo,
      user.id,
      parsed.data.documentId,
      parsed.data.category,
      parsed.data.customLabel,
    );
    revalidatePath("/app/documents");
    revalidatePath(`/app/documents/${parsed.data.documentId}`);
    return { ok: true, classification };
  } catch {
    return { ok: false, error: "Không thể cập nhật nhãn phân loại." };
  }
}
