import "server-only";
import { z } from "zod";
import type { Deps } from "@/features/documents/service";
import { EXAM_BANK_ARTIFACT_KEY, NotFoundError, ValidationError } from "@/features/documents/service";
import type { DocumentRecord, ExtractedExamBank } from "@/features/documents/types";
import { getOrClassifyDocument } from "@/features/classification/service";
import { EMBEDDING_DIM } from "@/server/ports/llm";
import { statusOf } from "@/server/retry";
import type { SessionUser } from "@/server/dal/session";
import { buildQaPrompt, EXAM_TUTOR_QA_SYSTEM, NOT_FOUND, QA_SYSTEM } from "./prompts";
import { makeSnippet, unitLabel, type Source } from "./citations";

export const askInput = z.object({
  question: z.string().trim().min(2).max(1000),
  scope: z.enum(["document", "category"]).optional().default("category"),
  mode: z.enum(["direct", "socratic"]).optional().default("direct"),
});
export const TOP_K = 6;

export interface PreparedAnswer {
  sources: Source[];
  stream: AsyncIterable<string>;
}

async function* single(text: string) {
  yield text;
}

/**
 * F05 + F17 RAG: embed question → automatically search across the current document AND any ready
 * peer documents sharing the same AI-assigned academic subject tag (while isolating `khac` noise documents).
 */
export async function prepareAnswer(
  deps: Deps,
  user: SessionUser,
  documentId: string,
  raw: unknown,
): Promise<PreparedAnswer> {
  const parsed = askInput.safeParse(raw);
  if (!parsed.success) throw new ValidationError("invalid_question");
  const { question, scope, mode } = parsed.data;

  const doc = await deps.repo.get(user.id, documentId);
  if (!doc) throw new NotFoundError();
  if (doc.status !== "ready") throw new ValidationError("document_not_ready");

  let qvec: number[];
  try {
    [qvec] = await deps.llm.embed([question], "query");
  } catch (err) {
    if (statusOf(err) === 429) {
      qvec = new Array<number>(EMBEDDING_DIM).fill(0);
    } else {
      throw err;
    }
  }

  // Automatically link ready documents sharing the same AI-classified academic subject tag (zero N+1!)
  let targetDocs: DocumentRecord[] = [doc];
  if (scope === "category") {
    const cachedCurrent = doc.progress?.artifacts?.["classification"] as
      | { category?: string; isNoise?: boolean }
      | undefined;
    const currentCls = cachedCurrent?.category
      ? cachedCurrent
      : await getOrClassifyDocument(deps.repo, user.id, doc.id);
    if (currentCls && currentCls.category && currentCls.category !== "khac" && !currentCls.isNoise) {
      const allDocs = await deps.repo.list(user.id);
      const readyDocs = allDocs.filter((d) => d.status === "ready");
      const peerChecks = await Promise.all(
        readyDocs.map(async (d) => {
          const cached = d.progress?.artifacts?.["classification"] as
            | { category?: string; isNoise?: boolean }
            | undefined;
          const cls = cached?.category ? cached : await getOrClassifyDocument(deps.repo, user.id, d.id);
          return { doc: d, cls };
        }),
      );
      const matching = peerChecks
        .filter((p) => p.cls && p.cls.category === currentCls.category && !p.cls.isNoise)
        .map((p) => p.doc);
      if (matching.length > 0) {
        targetDocs = matching;
      }
    }
  }

  const perDocResults = await Promise.all(
    targetDocs.map(async (d) => {
      const isPrimary = d.id === documentId;
      const docHits = await deps.repo.searchChunks(
        user.id,
        d.id,
        question,
        qvec,
        targetDocs.length > 1 ? 4 : TOP_K,
      );
      return docHits.map((h) => ({
        doc: d,
        hit: {
          ...h,
          // Tiny tie-breaker for the active document (RRF scores are ≤ ~0.04, so a large bonus
          // would make peer documents unreachable in cross-document answers).
          score: h.score + (isPrimary ? 0.002 : 0),
        },
      }));
    }),
  );

  const merged = perDocResults
    .flat()
    .sort((a, b) => b.hit.score - a.hit.score)
    .slice(0, TOP_K);

  if (merged.length === 0) return { sources: [], stream: single(NOT_FOUND) };

  const sources: Source[] = merged.map(({ doc: sourceDoc, hit: h }, i) => {
    const baseLabel = unitLabel(sourceDoc.kind, h.unitStart, h.unitEnd);
    const isPeer = sourceDoc.id !== documentId;
    return {
      sid: i + 1,
      unitStart: h.unitStart,
      unitEnd: h.unitEnd,
      label: isPeer ? `${baseLabel} · ${sourceDoc.title}` : baseLabel,
      snippet: makeSnippet(h.content),
      documentId: sourceDoc.id,
      documentTitle: sourceDoc.title,
    };
  });

  const prompt = buildQaPrompt(
    question,
    merged.map(({ doc: sourceDoc, hit: h }, i) => ({
      sid: i + 1,
      label:
        sourceDoc.id !== documentId
          ? `${sourceDoc.title} — ${unitLabel(sourceDoc.kind, h.unitStart, h.unitEnd)}`
          : sources[i].label,
      content: h.content,
    })),
  );
  const examBank = doc.progress?.artifacts?.[EXAM_BANK_ARTIFACT_KEY] as ExtractedExamBank | undefined;
  const isExamDoc = Boolean(examBank && examBank.mcqs.length + examBank.essays.length >= 3);
  const baseSystem = isExamDoc && deps.llm.name !== "mock" ? EXAM_TUTOR_QA_SYSTEM : QA_SYSTEM;

  const systemPrompt =
    mode === "socratic"
      ? `${baseSystem}\n\nCHẾ ĐỘ GIA SƯ SOCRATIC (QUAN TRỌNG): Không đưa ngay đáp án đầy đủ. Thay vào đó: (1) đưa ra 1 gợi ý ngắn bám sát nguồn [S#] giúp sinh viên định hướng, và (2) đặt 1–2 câu hỏi gợi mở ngắn gọn để sinh viên tự suy luận ra câu trả lời. Nếu tài liệu không đề cập thì vẫn trả về đúng ${NOT_FOUND}.`
      : baseSystem;
  return {
    sources,
    stream: deps.llm.streamText({
      system: systemPrompt,
      prompt,
      temperature: mode === "socratic" ? 0.35 : 0.15,
      tier: "fast",
    }),
  };
}
