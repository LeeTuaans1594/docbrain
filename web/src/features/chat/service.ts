import "server-only";
import { z } from "zod";
import type { Deps } from "@/features/documents/service";
import { EXAM_BANK_ARTIFACT_KEY, NotFoundError, ValidationError } from "@/features/documents/service";
import type { DocumentRecord, ExtractedExamBank } from "@/features/documents/types";
import { getOrClassifyDocument } from "@/features/classification/service";
import { buildVerifiedExamContext } from "@/features/study/exam-context";
import { EMBEDDING_DIM } from "@/server/ports/llm";
import { statusOf } from "@/server/retry";
import type { SessionUser } from "@/server/dal/session";
import { buildQaPrompt, EXAM_TUTOR_QA_SYSTEM, NOT_FOUND, QA_SYSTEM, questionLanguage } from "./prompts";
import { makeSnippet, unitLabel, type Source } from "./citations";
import { predictPairRelevance } from "./reranker";
import { cosine } from "./retrieval";
import { distilledSemanticEmbed } from "./semantic-embed";

export const askInput = z.object({
  question: z.string().trim().min(2).max(1000),
  scope: z.enum(["document", "category"]).optional().default("category"),
  mode: z.enum(["direct", "socratic"]).optional().default("direct"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(1600),
      }),
    )
    .max(6)
    .optional(),
});
export const TOP_K = 6;
/** Hard cap on same-subject peer docs queried in Category-scope RAG (prevents fanout latency / timeouts). */
export const MAX_PEER_DOCS = 4;

export interface PreparedAnswer {
  sources: Source[];
  stream: AsyncIterable<string>;
}

async function* single(text: string) {
  yield text;
}

/**
 * F05 + F17 RAG: parallelized doc fetch + query embedding + peer list → multi-turn context expansion →
 * searches across the current document AND any ready peer documents sharing the same academic subject tag
 * (while isolating `khac` noise documents) and injects Verified Exam Truth when answering exam questions.
 */
export async function prepareAnswer(
  deps: Deps,
  user: SessionUser,
  documentId: string,
  raw: unknown,
): Promise<PreparedAnswer> {
  const parsed = askInput.safeParse(raw);
  if (!parsed.success) throw new ValidationError("invalid_question");
  const { question, scope, mode, history } = parsed.data;

  // Expand retrieval query with recent turn context when user sends a short follow-up ("Ý 2 rõ hơn?", "Em nghĩ là 16 tuổi")
  const recentTurns = (history ?? []).filter((t) => t.text.trim().length > 0).slice(-2);
  const wordCount = question.trim().split(/\s+/).length;
  const retrievalQuery =
    recentTurns.length > 0 && wordCount <= 10
      ? `${recentTurns.map((t) => t.text.slice(0, 180)).join(" ")} ${question}`.slice(0, 600)
      : question;

  const isLocalOnlyLlm = deps.llm.name === "autonomous-local";
  let usedLocalFallbackEmbed = isLocalOnlyLlm;
  const embedPromise = isLocalOnlyLlm
    ? Promise.resolve(distilledSemanticEmbed(retrievalQuery, EMBEDDING_DIM))
    : deps.llm.embed([retrievalQuery], "query").then(
        ([vec]) => vec,
        (err) => {
          if (statusOf(err) === 429) {
            usedLocalFallbackEmbed = true;
            return distilledSemanticEmbed(retrievalQuery, EMBEDDING_DIM);
          }
          throw err;
        },
      );

  const [doc, qvec, allDocs] = await Promise.all([
    deps.repo.get(user.id, documentId),
    embedPromise,
    scope === "category" ? deps.repo.list(user.id) : Promise.resolve([] as DocumentRecord[]),
  ]);

  if (!doc) throw new NotFoundError();
  if (doc.status !== "ready") throw new ValidationError("document_not_ready");

  let targetDocs: DocumentRecord[] = [doc];
  if (scope === "category") {
    const cachedCurrent = doc.progress?.artifacts?.["classification"] as
      | { category?: string; isNoise?: boolean }
      | undefined;
    const currentCls = cachedCurrent?.category
      ? cachedCurrent
      : await getOrClassifyDocument(deps.repo, user.id, doc.id);
    if (currentCls && currentCls.category && currentCls.category !== "khac" && !currentCls.isNoise) {
      const peerCandidates = allDocs
        .filter((d) => d.status === "ready" && d.id !== documentId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      // Prioritize already-classified matching peers first so we never burn redundant classification calls;
      // fall back to classifying up to 4 newest unclassified peers so freshly uploaded docs still link.
      const matchedPeers: DocumentRecord[] = [];
      const unclassifiedCandidates: DocumentRecord[] = [];
      for (const d of peerCandidates) {
        const cached = d.progress?.artifacts?.["classification"] as
          | { category?: string; isNoise?: boolean }
          | undefined;
        if (cached?.category) {
          if (cached.category === currentCls.category && !cached.isNoise) {
            matchedPeers.push(d);
            if (matchedPeers.length >= MAX_PEER_DOCS) break;
          }
        } else if (unclassifiedCandidates.length < MAX_PEER_DOCS) {
          unclassifiedCandidates.push(d);
        }
      }

      if (matchedPeers.length < MAX_PEER_DOCS && unclassifiedCandidates.length > 0) {
        const checked = await Promise.all(
          unclassifiedCandidates.map(async (d) => ({
            doc: d,
            cls: await getOrClassifyDocument(deps.repo, user.id, d.id),
          })),
        );
        for (const p of checked) {
          if (p.cls && p.cls.category === currentCls.category && !p.cls.isNoise) {
            matchedPeers.push(p.doc);
            if (matchedPeers.length >= MAX_PEER_DOCS) break;
          }
        }
      }

      targetDocs = [doc, ...matchedPeers.slice(0, MAX_PEER_DOCS)];
    }
  }

  const localSemQueryVec = usedLocalFallbackEmbed ? qvec : null;
  const zeroVec = usedLocalFallbackEmbed ? new Array<number>(EMBEDDING_DIM).fill(0) : null;

  const perDocResults = await Promise.all(
    targetDocs.map(async (d) => {
      const isPrimary = d.id === documentId;
      const kPerDoc = targetDocs.length > 1 ? 6 : TOP_K + 4;
      // Avoid orthogonal vector-space mismatch when chunks were embedded with `gemini-embedding-001`
      // while query uses local `distilledSemanticEmbed`: run Two-Pass Postgres FTS first, then fall back
      // to `qvec` for cross-lingual / mock-repo hits and rerank in homogeneous `M2-Embed` cosine space.
      let docHits = await deps.repo.searchChunks(
        user.id,
        d.id,
        retrievalQuery,
        zeroVec ?? qvec,
        kPerDoc,
      );
      if (zeroVec && docHits.length === 0) {
        docHits = await deps.repo.searchChunks(user.id, d.id, retrievalQuery, qvec, kPerDoc);
      }
      return docHits.map((h) => {
        // Apply self-trained 0-token Answer-Type Reranker (`reranker-weights.json`) + homogeneous `M2-Embed` cosine
        const rerankProb = predictPairRelevance(question, d.title, h.content);
        const semBoost = localSemQueryVec
          ? Math.max(0, cosine(localSemQueryVec, distilledSemanticEmbed(h.content, EMBEDDING_DIM))) * 0.025
          : 0;
        return {
          doc: d,
          hit: {
            ...h,
            score: h.score + rerankProb * 0.015 + semBoost + (isPrimary ? 0.002 : 0),
          },
        };
      });
    }),
  );

  const merged = perDocResults
    .flat()
    .sort((a, b) => b.hit.score - a.hit.score)
    .slice(0, TOP_K);

  if (merged.length === 0) return { sources: [], stream: single(NOT_FOUND) };

  const sources: Source[] = merged.map(({ doc: sourceDoc, hit: h }, i) => {
    const srcFmt = String(sourceDoc.progress?.artifacts?.["source_format"] ?? "");
    const baseLabel = unitLabel(sourceDoc.kind, h.unitStart, h.unitEnd, srcFmt);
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
    merged.map(({ doc: sourceDoc, hit: h }, i) => {
      const srcFmt = String(sourceDoc.progress?.artifacts?.["source_format"] ?? "");
      return {
        sid: i + 1,
        label:
          sourceDoc.id !== documentId
            ? `${sourceDoc.title} — ${unitLabel(sourceDoc.kind, h.unitStart, h.unitEnd, srcFmt)}`
            : sources[i].label,
        content: h.content,
      };
    }),
    history,
  );

  const examBank = doc.progress?.artifacts?.[EXAM_BANK_ARTIFACT_KEY] as ExtractedExamBank | undefined;
  const isExamDoc = Boolean(examBank && examBank.mcqs.length + examBank.essays.length >= 3);
  const baseSystem = isExamDoc && deps.llm.name !== "mock" ? EXAM_TUTOR_QA_SYSTEM : QA_SYSTEM;
  const lang = questionLanguage(question) === "English" ? "en" : "vi";
  const verifiedExam = isExamDoc
    ? await buildVerifiedExamContext(deps.repo, {
        userId: user.id,
        documentId,
        language: lang,
        maxChars: 5_000,
      })
    : "";

  const socraticRule =
    mode === "socratic"
      ? lang === "en"
        ? `\n\nSOCRATIC TUTOR MODE (IMPORTANT): Do NOT reveal the full final answer immediately unless the student has already reasoned it out in the conversation history. Instead: (1) confirm what the student got right (if replying to your previous prompt) and give 1 short hint grounded in [S#], and (2) ask 1–2 concise guiding questions so the student deduces the answer themselves. If the document does not mention the topic at all, output ${NOT_FOUND}.`
        : `\n\nCHẾ ĐỘ GIA SƯ SOCRATIC (QUAN TRỌNG): Không đưa ngay toàn bộ đáp án cuối cùng nếu sinh viên mới hỏi lần đầu. Thay vào đó: (1) nhận xét ngắn câu trả lời của sinh viên (nếu đang đối đáp tiếp mạch hội thoại trước) kèm 1 gợi ý bám sát nguồn [S#], và (2) đặt 1–2 câu hỏi gợi mở ngắn gọn để sinh viên tự suy luận ra đáp án. Nếu sinh viên đã suy luận đúng thì xác nhận và chốt lại kiến thức chuẩn kèm trích dẫn [S#]. Nếu tài liệu không đề cập thì trả về đúng ${NOT_FOUND}.`
      : "";

  const systemPrompt = [baseSystem, verifiedExam, socraticRule].filter(Boolean).join("\n\n");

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
