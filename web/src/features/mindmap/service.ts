import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { buildUnitSources, resolveSource } from "@/features/study/sources";
import { MindmapLlmSchema, type MindmapArtifact, type MindmapBranch } from "./schema";

export interface MindmapDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

export const MINDMAP_CACHE_KEY = "mindmap";

const SYSTEM_PROMPT = [
  "Bạn là trợ giảng thiết kế sơ đồ tư duy (Mind Map) phân cấp từ tài liệu học tập [S#].",
  "QUY TẮC:",
  "1. `rootTitle` là chủ đề trung tâm ngắn gọn của toàn bộ tài liệu.",
  "2. `branches` gồm các nhánh chủ đề lớn (từ 2 đến 5 nhánh); mỗi nhánh có `title`, `summary` (1 câu tóm tắt), `sourceId` là số N của đoạn [SN], và danh sách `children` (các ý con ngắn gọn kèm `sourceId`).",
  "3. Bám sát 100% nội dung trong các đoạn [S#], không viết ký hiệu [S#] vào chuỗi.",
].join("\n");

const cleanCite = (s: string) => s.replace(/(?:theo\s+|đoạn\s+)?\[S\d+\]\s*/gi, "").trim();

export async function getOrGenerateMindmap(
  deps: MindmapDeps,
  input: { userId: string; documentId: string; force?: boolean },
): Promise<{ artifact: MindmapArtifact; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  if (!input.force) {
    const existing = await deps.repo.getArtifact<MindmapArtifact>(
      input.userId,
      input.documentId,
      MINDMAP_CACHE_KEY,
    );
    if (existing) return { artifact: existing, cached: true };
  }

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  if (units.length === 0) throw new Error("document_not_ready");

  const { blocks, sources } = buildUnitSources(units);
  const raw = await deps.llm.generateJson(
    {
      system: SYSTEM_PROMPT,
      prompt: `YÊU CẦU SƠ ĐỒ TƯ DUY: Xây dựng cây sơ đồ tư duy phân cấp cho tài liệu "${doc.title}".\n\nĐOẠN TRÍCH:\n${blocks}`,
      temperature: 0.2,
      maxOutputTokens: 2048,
    },
    MindmapLlmSchema,
  );

  const branches: MindmapBranch[] = raw.branches.map((b, bIdx) => ({
    id: `b-${bIdx + 1}`,
    title: cleanCite(b.title),
    summary: cleanCite(b.summary),
    source: resolveSource(sources, b.sourceId),
    children: b.children.map((c, cIdx) => ({
      id: `b-${bIdx + 1}-c-${cIdx + 1}`,
      label: cleanCite(c.label),
      source: resolveSource(sources, c.sourceId),
    })),
  }));

  const artifact: MindmapArtifact = {
    rootTitle: cleanCite(raw.rootTitle),
    branches,
    generatedAt: new Date().toISOString(),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, MINDMAP_CACHE_KEY, artifact);
  return { artifact, cached: false };
}

