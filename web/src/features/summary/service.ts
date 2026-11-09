import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { ParsedUnit } from "@/features/documents/types";
import type { LlmPort } from "@/server/ports/llm";
import type { NliPort } from "@/server/ports/nli";
import { buildUnitSources, resolveSource } from "@/features/study/sources";
import { SummaryLlmSchema, type SummaryArtifact, type SummaryBullet, type SummaryLevel } from "./schema";

export interface SummaryDeps {
  repo: DocumentRepo;
  llm: LlmPort;
  nli?: NliPort;
}

const LEVEL_INSTRUCTIONS: Record<SummaryLevel, string> = {
  brief:
    "Tóm tắt 30 giây: viết 1 câu tổng quan và 3–4 ý cốt lõi nhất của toàn tài liệu để sinh viên đọc trong 30 giây.",
  section:
    "Tóm tắt theo từng trang/mục: đi lần lượt qua các phần [S#], mỗi phần rút ra 1 ý chính kèm tiêu đề của phần đó.",
  detailed:
    "Tóm tắt chi tiết học thuật: trình bày đầy đủ các khái niệm, công thức, quy trình hoặc luận điểm quan trọng để ôn thi.",
};

const SYSTEM_PROMPT = [
  "Bạn là trợ giảng DocBrain. Nhiệm vụ: tóm tắt tài liệu học tập trung thực 100% dựa trên các đoạn [S#].",
  "QUY TẮC:",
  "1. Chỉ dùng thông tin trong các đoạn [S#] được cung cấp, tuyệt đối không bịa thêm.",
  "2. Mỗi mục trong `bullets` phải gắn `sourceId` là số thứ tự N của đoạn [SN] chứa thông tin đó (không viết ký hiệu [S#] vào trong chuỗi `body` hoặc `overview`).",
  "3. Viết bằng ngôn ngữ chính của tài liệu (tiếng Việt hoặc tiếng Anh), súc tích, dễ học.",
].join("\n");

const cleanCite = (s: string) => s.replace(/\s*\[S\d+\]/g, "").trim();

export function summaryCacheKey(level: SummaryLevel): string {
  return `summary:${level}`;
}

async function attachBulletVerdicts(
  nli: NliPort | undefined,
  units: ParsedUnit[],
  bullets: SummaryBullet[],
): Promise<SummaryBullet[]> {
  if (!nli || bullets.length === 0) return bullets;
  const byIdx = new Map(units.map((u) => [u.index, u.text]));
  const verdicts = await nli.verify(
    bullets.map((b) => {
      // Include neighbor units so multi-section overview bullets are verified against their full span
      const windowTexts: string[] = [];
      for (let idx = b.source.unitStart; idx <= b.source.unitStart + 4; idx++) {
        const t = byIdx.get(idx);
        if (t) windowTexts.push(t);
      }
      const premise = windowTexts.length > 0 ? windowTexts.join("\n") : b.source.snippet;
      return {
        premise,
        hypothesis: `${b.heading}. ${b.body}`,
      };
    }),
  );
  return bullets.map((b, i) => ({
    ...b,
    verdict: verdicts[i] ?? { label: "unverified", confidence: 0 },
  }));
}

export async function getOrGenerateSummary(
  deps: SummaryDeps,
  input: { userId: string; documentId: string; level: SummaryLevel; force?: boolean },
): Promise<{ artifact: SummaryArtifact; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  const key = summaryCacheKey(input.level);
  if (!input.force) {
    const existing = await deps.repo.getArtifact<SummaryArtifact>(input.userId, input.documentId, key);
    if (existing) {
      if (deps.nli) {
        const units = await deps.repo.getUnits(input.userId, input.documentId);
        const enriched: SummaryArtifact = {
          ...existing,
          bullets: await attachBulletVerdicts(deps.nli, units, existing.bullets),
        };
        await deps.repo.saveArtifact(input.userId, input.documentId, key, enriched);
        return { artifact: enriched, cached: true };
      }
      return { artifact: existing, cached: true };
    }
  }

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  if (units.length === 0) throw new Error("document_not_ready");

  const { blocks, sources } = buildUnitSources(units);
  const raw = await deps.llm.generateJson(
    {
      system: SYSTEM_PROMPT,
      prompt: `YÊU CẦU CẤP ĐỘ: ${LEVEL_INSTRUCTIONS[input.level]}\n\nĐOẠN TRÍCH:\n${blocks}`,
      temperature: 0.2,
      maxOutputTokens: 2048,
    },
    SummaryLlmSchema,
  );

  const initialBullets: SummaryBullet[] = raw.bullets.map((b) => ({
    heading: cleanCite(b.heading),
    body: cleanCite(b.body),
    source: resolveSource(sources, b.sourceId),
  }));

  const artifact: SummaryArtifact = {
    level: input.level,
    overview: cleanCite(raw.overview),
    bullets: await attachBulletVerdicts(deps.nli, units, initialBullets),
    generatedAt: new Date().toISOString(),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, key, artifact);
  return { artifact, cached: false };
}
