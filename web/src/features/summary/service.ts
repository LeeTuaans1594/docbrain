import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { singleFlight } from "@/server/single-flight";
import { buildUnitSources } from "@/features/study/sources";
import { analyzeDocumentProfile, domainGuidance, type DocumentProfile } from "@/features/study/doc-profile";
import { buildVerifiedExamContext } from "@/features/study/exam-context";
import { SummaryLlmSchema, type SummaryArtifact, type SummaryBullet, type SummaryLevel } from "./schema";

export interface SummaryDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

const LEVEL_INSTRUCTIONS_VI: Record<SummaryLevel, string> = {
  brief:
    "Tóm tắt 30 giây: viết 1 câu tổng quan và 3–4 ý cốt lõi nhất của toàn tài liệu để sinh viên đọc trong 30 giây.",
  section:
    "Tóm tắt theo từng trang/mục: đi lần lượt qua các phần [S#], mỗi phần rút ra 1 ý chính kèm tiêu đề của phần đó.",
  detailed:
    "Tóm tắt chi tiết học thuật: trình bày đầy đủ các khái niệm, công thức, quy trình hoặc luận điểm quan trọng để ôn thi.",
};

const LEVEL_INSTRUCTIONS_EN: Record<SummaryLevel, string> = {
  brief:
    "30-second summary: write 1 crisp overview sentence and 3–4 core takeaways covering the entire document.",
  section:
    "Section-by-section summary: walk through the [S#] passages in order and extract 1 key takeaway per section.",
  detailed:
    "Detailed study summary: thoroughly cover key concepts, rules, formulas, vocabulary, or arguments for exam review.",
};

function buildSummarySystemPrompt(profile: DocumentProfile): string {
  const guidance = domainGuidance(profile);
  if (profile.language === "en") {
    return [
      "You are a DocBrain study assistant. Summarize the document strictly based on [S#] passages.",
      guidance,
      "STRICT RULES:",
      "1. STRICT LANGUAGE RULE: Write 100% in ENGLISH. NEVER translate into Vietnamese.",
      "2. Use ONLY information present in [S#]; never invent external facts.",
      "3. Attach `sourceId` (number N of [SN]) to each bullet; never write '[S#]' inside `body` or `overview`.",
    ].join("\n");
  }
  return [
    "Bạn là trợ giảng DocBrain. Nhiệm vụ: tóm tắt tài liệu học tập trung thực 100% dựa trên các đoạn [S#].",
    guidance,
    "QUY TẮC:",
    "1. Viết 100% bằng TIẾNG VIỆT (giữ nguyên thuật ngữ chuyên ngành gốc nếu có).",
    "2. Chỉ dùng thông tin trong các đoạn [S#] được cung cấp, tuyệt đối không bịa thêm.",
    "3. Mỗi mục trong `bullets` phải gắn `sourceId` là số thứ tự N của đoạn [SN] (không viết ký hiệu [S#] vào trong chuỗi `body` hoặc `overview`).",
  ].join("\n");
}

const cleanCite = (s: string) => s.replace(/\s*\[S\d+\]/g, "").trim();

export function summaryCacheKey(level: SummaryLevel): string {
  return `summary:${level}`;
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
      return { artifact: existing, cached: true };
    }
  }

  return singleFlight(`${input.userId}:${input.documentId}:${key}`, async () => {
    const units = await deps.repo.getUnits(input.userId, input.documentId);
    if (units.length === 0) throw new Error("document_not_ready");

    const profile = analyzeDocumentProfile(doc.title, units);
    const verifiedExam = await buildVerifiedExamContext(deps.repo, {
      userId: input.userId,
      documentId: input.documentId,
      language: profile.language,
    });
    const budget = input.level === "brief" ? 14_000 : input.level === "section" ? 20_000 : 28_000;
    const { blocks, resolve } = buildUnitSources(units, budget);
    const baseSystem = buildSummarySystemPrompt(profile);
    const raw = await deps.llm.generateJson(
      {
        system: verifiedExam ? `${baseSystem}\n\n${verifiedExam}` : baseSystem,
        prompt:
          profile.language === "en"
            ? `SUMMARY LEVEL: ${LEVEL_INSTRUCTIONS_EN[input.level]}\n\nSOURCE PASSAGES:\n${blocks}`
            : `YÊU CẦU CẤP ĐỘ: ${LEVEL_INSTRUCTIONS_VI[input.level]}\n\nĐOẠN TRÍCH:\n${blocks}`,
        temperature: 0.2,
        maxOutputTokens: 2048,
        tier: "fast",
      },
      SummaryLlmSchema,
    );

    const bullets: SummaryBullet[] = raw.bullets.map((b) => ({
      heading: cleanCite(b.heading),
      body: cleanCite(b.body),
      source: resolve(b.sourceId, `${b.heading} ${b.body}`),
    }));

    const artifact: SummaryArtifact = {
      level: input.level,
      overview: cleanCite(raw.overview),
      bullets,
      generatedAt: new Date().toISOString(),
    };

    await deps.repo.saveArtifact(input.userId, input.documentId, key, artifact);
    return { artifact, cached: false };
  });
}
