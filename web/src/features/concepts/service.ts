import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { buildUnitSources } from "@/features/study/sources";
import { analyzeDocumentProfile, domainGuidance, type DocumentProfile } from "@/features/study/doc-profile";
import {
  CONCEPTS_CACHE_KEY,
  ConceptsLlmSchema,
  FeynmanLlmSchema,
  type ConceptItem,
  type ConceptMasteryStatus,
  type ConceptsArtifact,
  type FeynmanResult,
} from "./schema";

export interface ConceptsDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

function buildConceptsSystemPrompt(profile: DocumentProfile): string {
  const guidance = domainGuidance(profile);
  if (profile.language === "en") {
    return [
      "You are a university instructor extracting 5–9 CORE CONCEPTS students must master from [S#].",
      guidance,
      "STRICT RULES:",
      "1. STRICT LANGUAGE RULE: Write 100% in ENGLISH. NEVER translate into Vietnamese.",
      "2. Extract 5–9 high-value concepts/rules/skills evenly across the document (for language tests like TOEIC/IELTS, focus on actual grammar rules, high-frequency vocabulary patterns, and key passage topics — NEVER exam directions).",
      "3. Each item needs `title`, `importance` ('core' | 'supporting'), `takeaway` (1–2 crisp sentences grounded in [S#]), `selfCheckQuestion` (active recall prompt), and `sourceId` (number N of [SN]). Never write '[S#]' inside strings.",
    ].join("\n");
  }
  return [
    "Bạn là giảng viên đại học giúp sinh viên đúc kết các KHÁI NIỆM CỐT LÕI cần nắm từ tài liệu [S#].",
    guidance,
    "QUY TẮC:",
    "1. Viết 100% bằng TIẾNG VIỆT CÓ ĐẦY ĐỦ DẤU cho mọi trường (bao gồm cả `summaryLine`, tuyệt đối không viết tiếng Việt không dấu; giữ nguyên thuật ngữ gốc trong ngoặc nếu có).",
    "2. Trích xuất 5–9 khái niệm quan trọng nhất phủ đều toàn bộ tài liệu (ưu tiên định nghĩa, cơ chế, công thức, điều khoản, luận điểm then chốt).",
    "3. Mỗi khái niệm gồm: `title`, `importance` ('core' | 'supporting'), `takeaway` (1–2 câu giải thích bản chất bám sát tài liệu), `selfCheckQuestion` (1 câu hỏi tự kiểm tra), và `sourceId` là số N của đoạn [SN]. Không viết [S#] vào chuỗi.",
  ].join("\n");
}

const cleanCite = (s: string) => s.replace(/(?:theo\s+|đoạn\s+)?\[S\d+\]\s*/gi, "").trim();

export async function getOrGenerateConcepts(
  deps: ConceptsDeps,
  input: { userId: string; documentId: string; force?: boolean },
): Promise<{ artifact: ConceptsArtifact; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  if (!input.force) {
    const existing = await deps.repo.getArtifact<ConceptsArtifact>(
      input.userId,
      input.documentId,
      CONCEPTS_CACHE_KEY,
    );
    if (existing && Array.isArray(existing.concepts) && existing.concepts.length > 0) {
      return { artifact: existing, cached: true };
    }
  }

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  if (units.length === 0) throw new Error("document_not_ready");

  const profile = analyzeDocumentProfile(doc.title, units);
  const { blocks, resolve } = buildUnitSources(units);
  const raw = await deps.llm.generateJson(
    {
      system: buildConceptsSystemPrompt(profile),
      prompt:
        profile.language === "en"
          ? `CORE CONCEPTS REQUEST: Extract 5–9 key concepts/rules students must master from the passages below.\n\nSOURCE PASSAGES:\n${blocks}`
          : `YÊU CẦU KHÁI NIỆM CỐT LÕI: Rút ra 5–9 điều quan trọng nhất sinh viên cần nắm vững từ toàn bộ tài liệu sau.\n\nĐOẠN TRÍCH:\n${blocks}`,
      temperature: 0.2,
      maxOutputTokens: 2560,
    },
    ConceptsLlmSchema,
  );

  const concepts: ConceptItem[] = raw.concepts.map((c, idx) => ({
    id: idx + 1,
    title: cleanCite(c.title),
    importance: c.importance,
    takeaway: cleanCite(c.takeaway),
    selfCheckQuestion: cleanCite(c.selfCheckQuestion),
    source: resolve(c.sourceId, `${c.title} ${c.takeaway}`),
    status: "untested",
  }));

  const artifact: ConceptsArtifact = {
    summaryLine: cleanCite(raw.summaryLine),
    concepts,
    generatedAt: new Date().toISOString(),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, CONCEPTS_CACHE_KEY, artifact);
  return { artifact, cached: false };
}

export async function setConceptMasteryStatus(
  deps: Pick<ConceptsDeps, "repo">,
  input: {
    userId: string;
    documentId: string;
    conceptId: number;
    status: ConceptMasteryStatus;
  },
): Promise<ConceptsArtifact> {
  const existing = await deps.repo.getArtifact<ConceptsArtifact>(
    input.userId,
    input.documentId,
    CONCEPTS_CACHE_KEY,
  );
  if (!existing) throw new Error("not_found");

  const now = new Date().toISOString();
  const updated: ConceptsArtifact = {
    ...existing,
    concepts: existing.concepts.map((c) =>
      c.id === input.conceptId ? { ...c, status: input.status, updatedAt: now } : c,
    ),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, CONCEPTS_CACHE_KEY, updated);
  return updated;
}

const FEYNMAN_SYSTEM = [
  "Bạn là giảng viên chấm bài theo phương pháp Feynman (đánh giá sinh viên tự giảng lại khái niệm bằng lời của mình).",
  "QUY TẮC:",
  "1. Chỉ đối chiếu câu giải thích của sinh viên với KHÁI NIỆM GỐC và ĐOẠN TÀI LIỆU GỐC được cung cấp.",
  "2. Chấm `score` từ 0 đến 100 (0–54: còn thiếu nhiều/sai bản chất; 55–74: hiểu một phần; 75–100: nắm vững và diễn đạt đúng).",
  "3. `strengths`: tối đa 3 ý ngắn sinh viên đã nói đúng.",
  "4. `missingGaps`: tối đa 3 lỗ hổng/ý quan trọng sinh viên bỏ sót hoặc nói mơ hồ.",
  "5. `feedback`: 1–2 câu góp ý ngắn gọn, khích lệ, viết bằng ngôn ngữ của sinh viên.",
].join("\n");

export async function evaluateFeynmanExplanation(
  deps: ConceptsDeps,
  input: {
    userId: string;
    documentId: string;
    conceptId: number;
    explanation: string;
  },
): Promise<{ artifact: ConceptsArtifact; result: FeynmanResult }> {
  const existing = await deps.repo.getArtifact<ConceptsArtifact>(
    input.userId,
    input.documentId,
    CONCEPTS_CACHE_KEY,
  );
  if (!existing) throw new Error("not_found");
  const concept = existing.concepts.find((c) => c.id === input.conceptId);
  if (!concept) throw new Error("not_found");

  const units = await deps.repo.getUnits(input.userId, input.documentId);
  const unitText = units.find((u) => u.index === concept.source.unitStart)?.text ?? concept.source.snippet;

  const raw = await deps.llm.generateJson(
    {
      system: FEYNMAN_SYSTEM,
      prompt: [
        "YÊU CẦU CHẤM FEYNMAN:",
        `KHÁI NIỆM: ${concept.title}`,
        `TÓM TẮT CHUẨN: ${concept.takeaway}`,
        `ĐOẠN TÀI LIỆU GỐC (${concept.source.label}):\n${unitText.slice(0, 2200)}`,
        "",
        `LỜI GIẢNG LẠI CỦA SINH VIÊN:\n${input.explanation.trim()}`,
      ].join("\n"),
      temperature: 0.2,
      maxOutputTokens: 1024,
    },
    FeynmanLlmSchema,
  );

  const now = new Date().toISOString();
  const result: FeynmanResult = {
    score: raw.score,
    strengths: raw.strengths,
    missingGaps: raw.missingGaps,
    feedback: raw.feedback,
    evaluatedAt: now,
  };
  const nextStatus: ConceptMasteryStatus =
    raw.score >= 75 ? "mastered" : raw.score < 55 ? "weak" : concept.status;

  const updated: ConceptsArtifact = {
    ...existing,
    concepts: existing.concepts.map((c) =>
      c.id === input.conceptId
        ? { ...c, status: nextStatus, updatedAt: now, lastFeynman: result }
        : c,
    ),
  };

  await deps.repo.saveArtifact(input.userId, input.documentId, CONCEPTS_CACHE_KEY, updated);
  return { artifact: updated, result };
}

