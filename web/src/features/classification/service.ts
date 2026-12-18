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
const CLASSIFIER_CACHE_VERSION = 2;
const CORE_SLUGS = [
  "cntt",
  "toan",
  "kinh-te",
  "khoa-hoc",
  "xa-hoi",
  "quoc-phong",
  "hanh-chinh",
  "ngoai-ngu",
  "y-duoc",
];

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

  const existing = await repo.getArtifact<DocumentClassification & { version?: number }>(
    userId,
    documentId,
    CLASSIFICATION_ARTIFACT_KEY,
  );
  const isStaleLegacyNoise =
    existing &&
    existing.category === "khac" &&
    !existing.manualOverride &&
    existing.version !== CLASSIFIER_CACHE_VERSION;
  if (existing && existing.category && !isStaleLegacyNoise) {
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

  // Stage 2: Trust calibrated 10-class Local ML (`>= 0.70`) and coherent Open-Domain (`>= 0.80`) with 0 API tokens;
  // only query external LLM when local evidence is ambiguous (`< 0.70`) or uncategorized non-gibberish text.
  const wordCount = (fullText.match(/[\p{L}\p{N}]+/gu) ?? []).length;
  const isCoreUniversity = CORE_SLUGS.includes(classification.category);
  const isConfidentOpenDomain =
    !isCoreUniversity && classification.category !== "khac" && !classification.isNoise && classification.confidence >= 0.8;
  const isWeakCore = isCoreUniversity && classification.confidence < 0.7;
  if (
    !isConfidentOpenDomain &&
    (!isCoreUniversity || isWeakCore) &&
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
            "Bạn là bộ phân loại tài liệu mở (Open-Domain Document Classifier). Nhiệm vụ: xác định tài liệu thuộc lĩnh vực/ngành nghề/chủ đề thực tế nào trên thị trường. Nếu tài liệu thuộc rõ một trong 5 lĩnh vực đại học sau thì đặt categorySlug ĐÚNG slug đó: cntt (Công nghệ thông tin, lập trình, dữ liệu, AI), toan (Toán học, thống kê), kinh-te (Kinh tế, kinh doanh, quản trị, tài chính), khoa-hoc (Vật lý, hóa học, sinh học, kỹ thuật), xa-hoi (Luật, pháp luật, chính trị, lịch sử, xã hội học, triết học). Nếu không thuộc 5 lĩnh vực trên thì tự đặt lĩnh vực thực tế (ví dụ: Thể hình & Gym, Ẩm thực, Nhiếp ảnh, Cờ vua, Nông nghiệp, Y khoa, Ngoại ngữ...), categorySlug là tên lĩnh vực viết không dấu nối bằng gạch ngang. Trường `icon` BẮT BUỘC là 1 ký tự Emoji Unicode (ví dụ 🏋️, 🍳, 📷, ♟️, 🩺, 🌐; tuyệt đối không dùng chữ tiếng Anh như 'dumbbell'). Nếu tài liệu là văn bản sai lệch, tạp nham, ghi chú linh tinh hoặc KHÔNG THỂ phân loại vào lĩnh vực thực tế nào trên thị trường, đặt isValidDomain = false.",
          prompt: `Tiêu đề: ${doc.title}\n\nNội dung trích xuất:\n${sample}`,
          temperature: 0.1,
          maxOutputTokens: 300,
        },
        AiDomainSchema,
      );
      if (aiRes.isValidDomain && aiRes.shortLabel.trim().length >= 2) {
        const slug = slugifyCategory(aiRes.categorySlug || aiRes.shortLabel);
        const core = CORE_SLUGS.includes(slug);
        if (slug !== "khac") {
          const meta = core ? resolveCategoryMeta({ ...classification, category: slug, label: undefined, shortLabel: undefined, icon: undefined, searchAliases: undefined }) : null;
          classification = {
            category: slug,
            label: meta?.label ?? (aiRes.label.trim() || aiRes.shortLabel.trim()),
            shortLabel: meta?.shortLabel ?? aiRes.shortLabel.trim(),
            icon: meta?.icon ?? (aiRes.icon.trim() || "🏷️"),
            searchAliases: meta?.searchAliases ?? aiRes.searchAliases.trim(),
            confidence: Math.min(0.96, Math.max(0.7, aiRes.confidence || 0.85)),
            isNoise: false,
            matchedTerms: [],
            reason: aiRes.reason.trim() || `Lĩnh vực: ${aiRes.label.trim()}`,
            classifiedAt: new Date().toISOString(),
          };
        }
      }
    } catch {
      // Fallback cleanly to the stage-1 result if LLM quota/network is unavailable
    }
  }

  if (doc.status === "ready") {
    await repo.saveArtifact(userId, documentId, CLASSIFICATION_ARTIFACT_KEY, {
      ...classification,
      version: CLASSIFIER_CACHE_VERSION,
    });
  }
  return classification;
}

/**
 * Return all documents of a user with their cached category metadata in O(1) DB queries.
 * Never triggers N+1 repo.get()/LLM calls for already-classified or non-ready documents.
 */
export async function listClassifiedDocuments(
  repo: DocumentRepo,
  userId: string,
  llm?: LlmPort,
): Promise<ClassifiedDocument[]> {
  const docs = await repo.list(userId);
  const results = await Promise.all(
    docs.map(async (doc) => {
      const cached = doc.progress?.artifacts?.[CLASSIFICATION_ARTIFACT_KEY] as
        | (DocumentClassification & { version?: number })
        | undefined;
      const isStaleNoise =
        cached &&
        cached.category === "khac" &&
        !cached.manualOverride &&
        cached.version !== CLASSIFIER_CACHE_VERSION;
      if (cached && cached.category && !isStaleNoise) {
        const resolved = resolveCategoryMeta(cached);
        return {
          doc,
          classification: {
            ...cached,
            label: cached.label ?? resolved.label,
            shortLabel: cached.shortLabel ?? resolved.shortLabel,
            icon: cached.icon ?? resolved.icon,
            searchAliases: cached.searchAliases ?? resolved.searchAliases,
          },
        };
      }
      // Never query units or LLM for failed/parsing documents on list views
      if (doc.status !== "ready") {
        return { doc, classification: classifyDocumentText(doc.title, "") };
      }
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
