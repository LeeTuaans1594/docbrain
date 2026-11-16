import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { buildUnitSources } from "@/features/study/sources";
import { GlossaryLlmSchema, type GlossaryArtifact, type GlossaryTerm } from "./schema";

export interface GlossaryDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

export const GLOSSARY_CACHE_KEY = "glossary";

const SYSTEM_PROMPT = [
  "Bạn là biên tập viên từ điển thuật ngữ học thuật song ngữ (Việt – Anh) từ tài liệu [S#].",
  "QUY TẮC:",
  "1. Rút trích từ 4 đến 8 thuật ngữ chuyên ngành quan trọng nhất trong các đoạn [S#].",
  "2. Mỗi mục gồm: `term` (thuật ngữ trong bài), `translation` (thuật ngữ tương đương bằng tiếng Anh nếu `term` là tiếng Việt, hoặc tiếng Việt nếu `term` là tiếng Anh), `definition` (định nghĩa ngắn gọn dễ hiểu bám sát 100% tài liệu) và `sourceId` là số N của đoạn [SN] (không viết [S#] vào chuỗi).",
  "3. Sắp xếp theo thứ tự xuất hiện hoặc mức độ quan trọng.",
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

  const { blocks, resolve } = buildUnitSources(units);
  const raw = await deps.llm.generateJson(
    {
      system: SYSTEM_PROMPT,
      prompt: `YÊU CẦU TỪ ĐIỂN THUẬT NGỮ: Trích xuất bảng thuật ngữ song ngữ Việt–Anh.\n\nĐOẠN TRÍCH:\n${blocks}`,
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

