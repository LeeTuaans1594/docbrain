import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { buildUnitSources } from "@/features/study/sources";
import { analyzeDocumentProfile } from "@/features/study/doc-profile";
import { GlossaryLlmSchema, type GlossaryArtifact, type GlossaryTerm } from "./schema";

export interface GlossaryDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

export const GLOSSARY_CACHE_KEY = "glossary";

const SYSTEM_PROMPT_VI = [
  "Bạn là biên tập viên từ điển thuật ngữ học thuật song ngữ (Việt – Anh) từ tài liệu [S#].",
  "QUY TẮC:",
  "1. Rút trích từ 4 đến 8 thuật ngữ chuyên ngành quan trọng nhất trong các đoạn [S#]. Bỏ qua tiêu đề hướng dẫn đề thi, số trang, hoặc thông tin hành chính.",
  "2. Mỗi mục gồm: `term` (thuật ngữ gốc trong bài), `translation` (thuật ngữ tương đương bằng tiếng Anh nếu `term` là tiếng Việt, hoặc tiếng Việt nếu `term` là tiếng Anh), `definition` (định nghĩa ngắn gọn bằng TIẾNG VIỆT bám sát 100% tài liệu) và `sourceId` là số N của đoạn [SN] (không viết [S#] vào chuỗi).",
  "3. Sắp xếp theo thứ tự xuất hiện hoặc mức độ quan trọng.",
].join("\n");

const SYSTEM_PROMPT_EN = [
  "You are a bilingual academic glossary editor (English – Vietnamese) working strictly from document excerpts [S#].",
  "RULES:",
  "1. Extract 4 to 8 of the most important domain terms, vocabulary items, or key expressions from the excerpts [S#]. Ignore exam directions, headers, page numbers, or boilerplate.",
  "2. Each entry has: `term` (the original English term from the document), `translation` (accurate Vietnamese equivalent), `definition` (concise explanation in ENGLISH grounded 100% in the document), and `sourceId` as integer N from [SN] (do NOT write [S#] inside strings).",
  "3. Order by importance or appearance.",
].join("\n");

const cleanCite = (s: string) => s.replace(/(?:theo\s+|đoạn\s+)?\[S\d+\]\s*/gi, "").trim();

export async function getOrGenerateGlossary(
  deps: GlossaryDeps,
  input: { userId: string; documentId: string; force?: boolean },
): Promise<{ artifact: GlossaryArtifact; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  if (!input.force) {
    const existing = await deps.repo.getArtifact<GlossaryArtifact>(
      input.userId,
      input.documentId,
      GLOSSARY_CACHE_KEY,
    );
    if (existing) return { artifact: existing, cached: true };
  }

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  if (units.length === 0) throw new Error("document_not_ready");

  const profile = analyzeDocumentProfile(doc.title, units);
  const { blocks, resolve } = buildUnitSources(units);
  const isEn = profile.language === "en";
  const raw = await deps.llm.generateJson(
    {
      system: isEn ? SYSTEM_PROMPT_EN : SYSTEM_PROMPT_VI,
      prompt: isEn
        ? `GLOSSARY REQUEST: Extract a bilingual English–Vietnamese glossary (terms & definitions in English, translations in Vietnamese).\n\nEXCERPTS:\n${blocks}`
        : `YÊU CẦU TỪ ĐIỂN THUẬT NGỮ: Trích xuất bảng thuật ngữ song ngữ Việt–Anh.\n\nĐOẠN TRÍCH:\n${blocks}`,
      temperature: 0.2,
      maxOutputTokens: 2048,
    },
    GlossaryLlmSchema,
  );

  const terms: GlossaryTerm[] = raw.terms.map((t) => ({
    term: cleanCite(t.term),
    translation: cleanCite(t.translation),
    definition: cleanCite(t.definition),
    source: resolve(t.sourceId, `${t.term} ${t.translation} ${t.definition}`),
  }));

  const artifact: GlossaryArtifact = {
    terms,
    generatedAt: new Date().toISOString(),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, GLOSSARY_CACHE_KEY, artifact);
  return { artifact, cached: false };
}

