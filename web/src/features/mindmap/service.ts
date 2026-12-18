import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { singleFlight } from "@/server/single-flight";
import { buildUnitSources } from "@/features/study/sources";
import { analyzeDocumentProfile, domainGuidance, type DocumentProfile } from "@/features/study/doc-profile";
import { buildVerifiedExamContext } from "@/features/study/exam-context";
import { MindmapLlmSchema, type MindmapArtifact, type MindmapBranch } from "./schema";

export interface MindmapDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

export const MINDMAP_CACHE_KEY = "mindmap";

function buildMindmapSystemPrompt(profile: DocumentProfile): string {
  const guidance = domainGuidance(profile);
  if (profile.language === "en") {
    return [
      "You are a study assistant building a hierarchical Mind Map strictly from [S#].",
      guidance,
      "STRICT RULES:",
      "1. STRICT LANGUAGE RULE: Write 100% in ENGLISH. NEVER translate into Vietnamese.",
      "2. `rootTitle` is the concise central topic of the document.",
      "3. `branches` has 2 to 5 major branches; each has `title`, `summary` (1 sentence), `sourceId` (number N), and `children` (concise sub-points with `sourceId`). Never write '[S#]' inside strings.",
    ].join("\n");
  }
  return [
    "Bạn là trợ giảng thiết kế sơ đồ tư duy (Mind Map) phân cấp từ tài liệu học tập [S#].",
    guidance,
    "QUY TẮC:",
    "1. Viết 100% bằng TIẾNG VIỆT (giữ nguyên thuật ngữ gốc nếu có).",
    "2. `rootTitle` là chủ đề trung tâm ngắn gọn của toàn bộ tài liệu.",
    "3. `branches` gồm các nhánh chủ đề lớn (từ 2 đến 5 nhánh); mỗi nhánh có `title`, `summary` (1 câu tóm tắt), `sourceId` là số N của đoạn [SN], và danh sách `children` (các ý con ngắn gọn kèm `sourceId`). Không viết [S#] vào chuỗi.",
  ].join("\n");
}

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

  return singleFlight(`${input.userId}:${input.documentId}:${MINDMAP_CACHE_KEY}`, async () => {
    const units = await deps.repo.getUnits(input.userId, input.documentId);
    if (units.length === 0) throw new Error("document_not_ready");

    const profile = analyzeDocumentProfile(doc.title, units);
    const verifiedExam = await buildVerifiedExamContext(deps.repo, {
      userId: input.userId,
      documentId: input.documentId,
      language: profile.language,
    });
    const { blocks, resolve } = buildUnitSources(units, 16_000);
    const baseSystem = buildMindmapSystemPrompt(profile);
    const raw = await deps.llm.generateJson(
      {
        system: verifiedExam ? `${baseSystem}\n\n${verifiedExam}` : baseSystem,
        prompt:
          profile.language === "en"
            ? `MINDMAP REQUEST: Build a hierarchical mind map for "${doc.title}".\n\nSOURCE PASSAGES:\n${blocks}`
            : `YÊU CẦU SƠ ĐỒ TƯ DUY: Xây dựng cây sơ đồ tư duy phân cấp cho tài liệu "${doc.title}".\n\nĐOẠN TRÍCH:\n${blocks}`,
        temperature: 0.2,
        maxOutputTokens: 2048,
        tier: "fast",
      },
      MindmapLlmSchema,
    );

    const branches: MindmapBranch[] = raw.branches.map((b, bIdx) => ({
      id: `b-${bIdx + 1}`,
      title: cleanCite(b.title),
      summary: cleanCite(b.summary),
      source: resolve(b.sourceId, `${b.title} ${b.summary}`),
      children: b.children.map((c, cIdx) => ({
        id: `b-${bIdx + 1}-c-${cIdx + 1}`,
        label: cleanCite(c.label),
        source: resolve(c.sourceId, c.label),
      })),
    }));

    const artifact: MindmapArtifact = {
      rootTitle: cleanCite(raw.rootTitle),
      branches,
      generatedAt: new Date().toISOString(),
    };

    await deps.repo.saveArtifact(input.userId, input.documentId, MINDMAP_CACHE_KEY, artifact);
    return { artifact, cached: false };
  });
}

