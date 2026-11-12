import "server-only";
import { z } from "zod";
import type { LlmPort } from "@/server/ports/llm";
import type { DocumentRepo } from "@/server/ports/repos";
import type { DocumentRecord } from "@/features/documents/types";
import {
  classifyDocumentText,
  resolveCategoryMeta,
  slugifyCategory,
  type DocumentCategory,
  type DocumentClassification,
} from "./classifier";

export const CLASSIFICATION_ARTIFACT_KEY = "classification";

export interface ClassifiedDocument {
  doc: DocumentRecord;
  classification: DocumentClassification;
}

const AiDomainSchema = z.object({
  isValidDomain: z.boolean(),
  categorySlug: z.string(),
  label: z.string(),
  shortLabel: z.string(),
  icon: z.string(),
  searchAliases: z.string(),
  confidence: z.number(),
  reason: z.string(),
});

/**
 * Retrieve the stored topic classification for a document, or compute & persist it
 * automatically from the document's units if not classified yet.
 *
 * Uses a 2-stage Open-Domain pipeline:
 * 1. Fast semantic signature & noise analyzer (`classifyDocumentText`).
 * 2. If the document has substantial content (>= 20 words) that didn't match a known signature
 *    and is not explicit gibberish, optionally queries the LLM to classify any novel real-world
 *    domain on the market — or isolate it into `khac` (`Khác`) if invalid/unclassifiable.
 */
export async function getOrClassifyDocument(
  repo: DocumentRepo,
  userId: string,
  documentId: string,
  llm?: LlmPort,
): Promise<DocumentClassification | null> {
  const doc = await repo.get(userId, documentId);
  if (!doc) return null;

  const existing = await repo.getArtifact<DocumentClassification>(
    userId,
    documentId,
    CLASSIFICATION_ARTIFACT_KEY,
  );
  if (existing && existing.category) {
    const resolved = resolveCategoryMeta(existing);
    return {
      ...existing,
      label: existing.label ?? resolved.label,
      shortLabel: existing.shortLabel ?? resolved.shortLabel,
      icon: existing.icon ?? resolved.icon,
      searchAliases: existing.searchAliases ?? resolved.searchAliases,
    };
  }

  const units = await repo.getUnits(userId, documentId);
  const fullText = units.map((u) => `${u.label}\n${u.text}`).join("\n\n");
  let classification = classifyDocumentText(doc.title, fullText);

  // Stage 2: Open-domain LLM classification for novel real-world topics not in core university signatures
  const wordCount = (fullText.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  const isCoreUniversity = ["cntt", "toan", "kinh-te", "khoa-hoc", "xa-hoi"].includes(classification.category);
  if (
    !isCoreUniversity &&
    wordCount >= 12 &&
    classification.confidence < 0.93 &&
    llm &&
    llm.name !== "mock"
  ) {
    try {
      const sample = fullText.slice(0, 3500);
      const aiRes = await llm.generateJson(
        {
          system:
            "Bạn là bộ phân loại tài liệu mở (Open-Domain Document Classifier). Nhiệm vụ: xác định tài liệu thuộc lĩnh vực/ngành nghề/chủ đề thực tế nào trên thị trường (ví dụ: Thể hình & Gym, Ẩm thực, Nhiếp ảnh, Bất động sản, Cờ vua, Nông nghiệp, Y khoa, Ngoại ngữ...). Trường `icon` BẮT BUỘC là 1 ký tự Emoji Unicode (ví dụ 🏋️, 🍳, 📷, ♟️, 🩺, 🌐; tuyệt đối không dùng chữ tiếng Anh như 'dumbbell'). Nếu tài liệu là văn bản sai lệch, tạp nham, ghi chú linh tinh hoặc KHÔNG THỂ phân loại vào lĩnh vực thực tế nào trên thị trường, đặt isValidDomain = false.",
          prompt: `Tiêu đề: ${doc.title}\n\nNội dung trích xuất:\n${sample}`,
          temperature: 0.1,
          maxOutputTokens: 300,
        },
        AiDomainSchema,
      );
      if (aiRes.isValidDomain && aiRes.shortLabel.trim().length >= 2) {
        const slug = slugifyCategory(aiRes.categorySlug || aiRes.shortLabel);
        if (slug !== "khac") {
          classification = {
            category: slug,
            label: aiRes.label.trim() || aiRes.shortLabel.trim(),
            shortLabel: aiRes.shortLabel.trim(),
            icon: aiRes.icon.trim() || "🏷️",
            searchAliases: aiRes.searchAliases.trim(),
            confidence: Math.min(0.96, Math.max(0.7, aiRes.confidence || 0.85)),
            isNoise: false,
            matchedTerms: [],
            reason: aiRes.reason.trim() || `Lĩnh vực: ${aiRes.label.trim()}`,
            classifiedAt: new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fallback cleanly to `classification` (`khac`) if LLM quota/network is unavailable
    }
  }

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
  llm?: LlmPort,
): Promise<ClassifiedDocument[]> {
  const docs = await repo.list(userId);
  const results = await Promise.all(
    docs.map(async (doc) => {
      const classification =
        (await getOrClassifyDocument(repo, userId, doc.id, llm)) ??
        classifyDocumentText(doc.title, "");
      return { doc, classification };
    }),
  );
  return results;
}

/**
 * Manually override a document's topic category (e.g. user moves a document to a custom label or `khac`).
 */
export async function setDocumentCategory(
  repo: DocumentRepo,
  userId: string,
  documentId: string,
  category: DocumentCategory,
  customLabel?: string,
): Promise<DocumentClassification> {
  const slug = slugifyCategory(customLabel || category);
  const resolved = resolveCategoryMeta({
    category: slug,
    label: customLabel,
    shortLabel: customLabel,
    confidence: 1,
    isNoise: slug === "khac",
    matchedTerms: [],
    reason: "",
    classifiedAt: new Date().toISOString(),
  });
  const updated: DocumentClassification = {
    category: resolved.id,
    label: resolved.label,
    shortLabel: resolved.shortLabel,
    icon: resolved.icon,
    searchAliases: resolved.searchAliases,
    confidence: 1,
    isNoise: resolved.id === "khac",
    matchedTerms: [],
    reason:
      resolved.id === "khac"
        ? "Đã chuyển vào mục Khác (tra cứu độc lập)."
        : `Lĩnh vực: ${resolved.label}.`,
    manualOverride: true,
    classifiedAt: new Date().toISOString(),
  };
  await repo.saveArtifact(userId, documentId, CLASSIFICATION_ARTIFACT_KEY, updated);
  return updated;
}
