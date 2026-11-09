import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { DocumentRecord } from "@/features/documents/types";
import {
  CATEGORY_MAP,
  classifyDocumentText,
  type DocumentCategory,
  type DocumentClassification,
} from "./classifier";

export const CLASSIFICATION_ARTIFACT_KEY = "classification";

export interface ClassifiedDocument {
  doc: DocumentRecord;
  classification: DocumentClassification;
}

/**
 * Retrieve the stored topic classification for a document, or compute & persist it
 * automatically from the document's units if not classified yet.
 */
export async function getOrClassifyDocument(
  repo: DocumentRepo,
  userId: string,
  documentId: string,
): Promise<DocumentClassification | null> {
  const doc = await repo.get(userId, documentId);
  if (!doc) return null;

  const existing = await repo.getArtifact<DocumentClassification>(
    userId,
    documentId,
    CLASSIFICATION_ARTIFACT_KEY,
  );
  if (existing && existing.category && CATEGORY_MAP[existing.category]) {
    return existing;
  }

  const units = await repo.getUnits(userId, documentId);
  const fullText = units.map((u) => `${u.label}\n${u.text}`).join("\n\n");
  const classification = classifyDocumentText(doc.title, fullText);

  if (doc.status === "ready") {
    await repo.saveArtifact(userId, documentId, CLASSIFICATION_ARTIFACT_KEY, classification);
  }
  return classification;
}

/**
 * Classify all documents of a user and return them with their category metadata.
 */
export async function listClassifiedDocuments(
  repo: DocumentRepo,
  userId: string,
): Promise<ClassifiedDocument[]> {
  const docs = await repo.list(userId);
  const results = await Promise.all(
    docs.map(async (doc) => {
      const classification =
        (await getOrClassifyDocument(repo, userId, doc.id)) ??
        classifyDocumentText(doc.title, "");
      return { doc, classification };
    }),
  );
  return results;
}

/**
 * Manually override a document's topic category (e.g. user moves a document to `toan` or `khac`).
 */
export async function setDocumentCategory(
  repo: DocumentRepo,
  userId: string,
  documentId: string,
  category: DocumentCategory,
): Promise<DocumentClassification> {
  const meta = CATEGORY_MAP[category];
  const updated: DocumentClassification = {
    category,
    confidence: 1,
    isNoise: category === "khac",
    matchedTerms: [],
    reason: `Đã gắn nhãn thủ công vào mục "${meta.label}".`,
    manualOverride: true,
    classifiedAt: new Date().toISOString(),
  };
  await repo.saveArtifact(userId, documentId, CLASSIFICATION_ARTIFACT_KEY, updated);
  return updated;
}

