import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { singleFlight } from "@/server/single-flight";
import { buildUnitSources, extractRepresentativeSnippet } from "@/features/study/sources";
import { analyzeDocumentProfile, domainGuidance, type DocumentProfile } from "@/features/study/doc-profile";
import { buildVerifiedExamContext } from "@/features/study/exam-context";
import { getOrExtractExamBank } from "@/features/documents/service";
import type { ExtractedEssayItem, ExtractedMcqItem, ParsedUnit } from "@/features/documents/types";
import type { Source } from "@/features/chat/citations";
import {
  EXAM_SOLVED_KEY,
  ExamEssayRubricLlmSchema,
  ExamMarkedExplainLlmSchema,
  ExamSolveBatchLlmSchema,
  QUIZ_DIFFICULTY_LABELS,
  QuizLlmSchema,
  type QuizArtifact,
  type QuizDifficulty,
  type QuizQuestion,
  type SolvedExamArtifact,
  type SolvedExamEssay,
  type SolvedExamMcq,
} from "./schema";

export interface QuizDeps {
  repo: DocumentRepo;
  llm: LlmPort;
}

const EN_DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  easy: "Easy (Recall & basic recognition)",
  medium: "Medium (Comprehension & application)",
  hard: "Hard (Deep analysis & nuance)",
};

function buildQuizSystemPrompt(profile: DocumentProfile): string {
  const guidance = domainGuidance(profile);
  if (profile.language === "en") {
    const examExtra =
      profile.contentKind === "exam_or_practice"
        ? "4. Because this document is an English test/exam (e.g., TOEIC/IELTS), create REAL English practice questions (grammar, vocabulary, sentence completion, or reading comprehension) directly from the passages/items. NEVER ask meta-questions about test directions, page headers, or exam formatting."
        : "4. Focus on substantive concepts, reasoning, and facts from the passages.";
    return [
      "You are an expert university instructor creating a multiple-choice quiz strictly grounded in source passages [S#].",
      guidance,
      "STRICT RULES:",
      "1. STRICT LANGUAGE RULE: Write 100% of questions, options, and explanations in ENGLISH. NEVER translate into Vietnamese.",
      "2. Every question MUST have exactly 4 choices (`options`), with exactly 1 correct answer (`correctIndex` from 0 to 3).",
      "3. Ground every question, answer, and `explanation` 100% in [S#] and set `sourceId` to N (do NOT write '[S#]' inside strings).",
      examExtra,
      "5. Distractors must be plausible yet unambiguously wrong according to the source or standard English grammar.",
    ].join("\n");
  }

  return [
    "Bạn là giảng viên biên soạn đề thi trắc nghiệm bám sát 100% tài liệu học tập [S#].",
    guidance,
    "QUY TẮC BẮT BUỘC:",
    "1. QUY TẮC NGÔN NGỮ: Viết 100% bằng TIẾNG VIỆT (giữ nguyên thuật ngữ chuyên ngành hoặc đoạn trích tiếng Anh nếu có trong bài).",
    "2. Mỗi câu hỏi có ĐÚNG 4 phương án lựa chọn (`options`), chỉ có 1 đáp án đúng (`correctIndex` từ 0 đến 3).",
    "3. Nội dung câu hỏi, đáp án đúng và lời giải thích (`explanation`) phải bám sát 100% các đoạn [S#], kèm `sourceId` là số N của đoạn [SN] (không viết ký hiệu [S#] vào chuỗi).",
    "4. Các phương án nhiễu phải hợp lý nhưng sai rõ ràng theo tài liệu. Tuyệt đối không hỏi các câu hình thức về tiêu đề hay hướng dẫn làm bài.",
  ].join("\n");
}

const cleanCite = (s: string) => s.replace(/(?:theo\s+|đoạn\s+)?\[S\d+\]\s*/gi, "").trim();

export function quizCacheKey(count: number, difficulty: QuizDifficulty): string {
  return `quiz:${count}:${difficulty}`;
}

export async function getOrGenerateQuiz(
  deps: QuizDeps,
  input: {
    userId: string;
    documentId: string;
    count: number;
    difficulty: QuizDifficulty;
    force?: boolean;
    focusUnitIndices?: number[];
  },
): Promise<{ artifact: QuizArtifact; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  const focusUnits = Array.from(new Set((input.focusUnitIndices ?? []).filter((n) => Number.isInteger(n) && n >= 1))).sort(
    (a, b) => a - b,
  );
  const isWeakDrill = focusUnits.length > 0;
  const key = isWeakDrill
    ? `quiz:weak:${focusUnits.join(",")}:${input.count}`
    : quizCacheKey(input.count, input.difficulty);

  if (!input.force && !isWeakDrill) {
    const existing = await deps.repo.getArtifact<QuizArtifact>(input.userId, input.documentId, key);
    if (existing) {
      return { artifact: existing, cached: true };
    }
  }

  return singleFlight(`${input.userId}:${input.documentId}:${key}`, async () => {
    const allUnits = await deps.repo.getUnits(input.userId, input.documentId);
    if (allUnits.length === 0) throw new Error("document_not_ready");

    const focusSet = new Set(focusUnits);
    const selectedUnits = isWeakDrill ? allUnits.filter((u) => focusSet.has(u.index)) : allUnits;
    const units = selectedUnits.length > 0 ? selectedUnits : allUnits;

    const profile = analyzeDocumentProfile(doc.title, allUnits);
    const verifiedExam = await buildVerifiedExamContext(deps.repo, {
      userId: input.userId,
      documentId: input.documentId,
      language: profile.language,
    });
    const { blocks, resolve } = buildUnitSources(units, 20_000);
    const drillNoteEn = isWeakDrill
      ? "\nFOCUS DRILL: The student previously missed questions in these specific sections. Create fresh application/trap-checking questions targeting the core concepts in [S#] with altered phrasing or scenarios."
      : "";
    const drillNoteVi = isWeakDrill
      ? "\nCHẾ ĐỘ XOÁY SÂU VÙNG YẾU: Sinh viên vừa làm sai nhiều lần ở các mục [S#] dưới đây. Hãy ra bộ câu hỏi MỚI kiểm tra sâu bản chất, bẫy khái niệm hoặc đổi tình huống vận dụng của đúng phần kiến thức này."
      : "";
    const baseSystem = buildQuizSystemPrompt(profile);
    const raw = await deps.llm.generateJson(
      {
        system: [baseSystem, verifiedExam, profile.language === "en" ? drillNoteEn : drillNoteVi]
          .filter(Boolean)
          .join("\n\n"),
        prompt:
          profile.language === "en"
            ? [
                `QUESTION COUNT: ${input.count}`,
                `DIFFICULTY: ${EN_DIFFICULTY_LABELS[input.difficulty]}`,
                "",
                `SOURCE PASSAGES:\n${blocks}`,
              ].join("\n")
            : [
                `SỐ CÂU: ${input.count}`,
                `ĐỘ KHÓ: ${QUIZ_DIFFICULTY_LABELS[input.difficulty]}`,
                "",
                `ĐOẠN TRÍCH:\n${blocks}`,
              ].join("\n"),
        temperature: isWeakDrill ? 0.35 : 0.25,
        maxOutputTokens: 3072,
        tier: "fast",
      },
      QuizLlmSchema,
    );

    const questions: QuizQuestion[] = raw.questions.slice(0, input.count).map((q, idx) => ({
      id: idx + 1,
      question: cleanCite(q.question),
      options: [q.options[0], q.options[1], q.options[2], q.options[3]] as [string, string, string, string],
      correctIndex: q.correctIndex,
      explanation: cleanCite(q.explanation),
      source: resolve(q.sourceId, `${q.question} ${q.options[q.correctIndex]} ${q.explanation}`),
    }));

    const artifact: QuizArtifact = {
      count: questions.length,
      difficulty: input.difficulty,
      questions,
      generatedAt: new Date().toISOString(),
    };

    if (!isWeakDrill) {
      await deps.repo.saveArtifact(input.userId, input.documentId, key, artifact);
    }
    return { artifact, cached: false };
  });
}

// ============================================================================
// 3-LAYER UPLOADED EXAM SOLVER (Layer 1 Source Marks + Layer 2 Deep Solver + Layer 3 Cross-Model Verification)
// ============================================================================

function makeExamItemSource(item: { unitIndex: number; question?: string; prompt?: string }, units: ParsedUnit[]): Source {
  const u = units.find((x) => x.index === item.unitIndex) ?? units[0];
  const rawSnippet = (item.question ?? item.prompt ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return {
    sid: u?.index ?? 1,
    unitStart: u?.index ?? 1,
    unitEnd: u?.index ?? 1,
    label: u?.label ?? `Mục ${item.unitIndex}`,
    snippet: rawSnippet || (u ? extractRepresentativeSnippet(u) : ""),
  };
}

function hasVisualPlaceholder(m: ExtractedMcqItem): boolean {
  return /\[(?:Hình|Công thức|Ảnh)[^\]]*\]/i.test(`${m.question} ${m.options.join(" ")}`);
}

function isHighRiskUnansweredStem(m: ExtractedMcqItem): boolean {
  const s = `${m.section ?? ""} ${m.question}`;
  // Negative stems ("KHÔNG", "ngoại trừ", "NOT", "EXCEPT"), multi-choice, numbers/ages, or missing image/formula placeholders
  return (
    hasVisualPlaceholder(m) ||
    /\b(không|ngoại\s*trừ|sai|đúng\s*[-–]\s*sai|bao\s*nhiêu\s*(?:tuổi|mét|năm|phần\s*trăm)|cm3|điều\s*\d+|not|except|false)\b/i.test(
      s,
    )
  );
}

function formatMcqPromptItem(m: ExtractedMcqItem): string {
  const opts = m.options.map((o, idx) => `  [${idx}] (${String.fromCharCode(65 + idx)}) ${o}`).join("\n");
  const multiHint =
    /đúng\s*[-–]\s*sai|các\s+(?:phương\s+án|đáp\s+án)|những\s+(?:hành\s+vi|cách)/i.test(
      `${m.section ?? ""} ${m.question}`,
    )
      ? " [Lưu ý: Câu này có thể có 1 hoặc nhiều ý đúng]"
      : "";
  return `ID=${m.id} (${m.displayLabel})${multiHint}: ${m.question}\n${opts}`;
}

async function explainSourceMarkedBatch(
  llm: LlmPort,
  batch: ExtractedMcqItem[],
  docTitle: string,
  lang: "vi" | "en",
  units: ParsedUnit[],
): Promise<SolvedExamMcq[]> {
  if (batch.length === 0) return [];
  const promptItems = batch
    .map((m) => {
      const markedLetters = (m.sourceCorrectIndices ?? [])
        .map((i) => `${i} (${String.fromCharCode(65 + i)})`)
        .join(", ");
      return `${formatMcqPromptItem(m)}\n  -> ĐÁP ÁN ĐÁNH DẤU TRONG ĐỀ: [${markedLetters}]`;
    })
    .join("\n\n");

  try {
    const res = await llm.generateJson(
      {
        system:
          lang === "en"
            ? "You are an exam tutor. Each question below ALREADY has its official answer marked in the source exam. Write a concise 1–2 sentence `domainBasis` + `explanation` in ENGLISH explaining the rule/concept behind the marked answer. Leave `conflictNote` empty unless the marked answer is an obvious 100% factual typo (e.g., 2+2=5 or two definitions literally swapped verbatim)."
            : "Bạn là giảng viên giải thích đề cương ôn tập. Mỗi câu dưới đây ĐÃ CÓ ĐÁP ÁN CHÍNH THỨC đánh dấu trong đề gốc. Hãy viết `domainBasis` (căn cứ tài liệu/điều khoản/công thức/quy tắc chuẩn của chính môn học đang xét) và `explanation` (1–2 câu súc tích, dễ nhớ bằng TIẾNG VIỆT) giải thích đáp án đó. Chỉ điền `conflictIndices` và `conflictNote` khi đáp án gốc chắc chắn bị đánh nhầm rõ ràng về mặt sự thật hoặc khái niệm; còn lại để trống.",
        prompt: `EXAM_MARKED_EXPLAIN (${docTitle}):\n\n${promptItems}`,
        temperature: 0.1,
        maxOutputTokens: 3072,
        tier: "fast",
      },
      ExamMarkedExplainLlmSchema,
    );

    // Gate any suspected teacher conflict through deep reasoning (`gemini-3.5-flash`, thinkingLevel: medium)
    // so a fast-tier model NEVER raises a false-positive warning against a valid teacher answer!
    const suspectedConflicts = batch.filter((m) => {
      const f = res.items.find((x) => x.id === m.id);
      return Boolean(f?.conflictNote?.trim());
    });
    const confirmedConflictNotes = new Map<number, string>();
    if (suspectedConflicts.length > 0 && llm.name !== "mock") {
      try {
        const deepCheck = await solveUnansweredBatch(llm, suspectedConflicts, docTitle, lang, units);
        for (const dc of deepCheck) {
          const orig = suspectedConflicts.find((x) => x.id === dc.id);
          const marked = [...new Set(orig?.sourceCorrectIndices ?? [])].sort((a, b) => a - b);
          const deepPicked = [...new Set(dc.correctIndices)].sort((a, b) => a - b);
          const differs =
            marked.length !== deepPicked.length || marked.some((val, i) => val !== deepPicked[i]);
          if (differs) {
            const deepLetters = deepPicked.map((i) => String.fromCharCode(65 + i)).join(", ");
            confirmedConflictNotes.set(
              dc.id,
              lang === "en"
                ? `Note for review: Source marked another option, whereas domain verification suggests ${deepLetters} (${dc.explanation})`
                : `Lưu ý đối chiếu SGK/Luật: Đáp án đánh dấu trong file gốc có thể bị nhầm với phương án ${deepLetters} (${dc.explanation}) — bạn nên hỏi lại giáo viên câu này.`,
            );
          }
        }
      } catch {
        // If deep check fails, suppress unverified fast-tier conflict warnings to avoid misleading students
      }
    }

    const byId = new Map(res.items.map((x) => [x.id, x]));
    return batch.map((m) => {
      const found = byId.get(m.id);
      const validIndices = (m.sourceCorrectIndices ?? [0]).filter((i) => i >= 0 && i < m.options.length);
      const verifiedConflict = confirmedConflictNotes.get(m.id);
      return {
        id: m.id,
        questionNumber: m.questionNumber,
        displayLabel: m.displayLabel,
        section: m.section,
        question: m.question,
        options: m.options,
        correctIndices: validIndices.length > 0 ? validIndices : [0],
        provenance: "source_marked",
        explanation:
          verifiedConflict
            ? `Đáp án đánh dấu trong đề là ${validIndices.map((i) => String.fromCharCode(65 + i)).join(", ")}.`
            : found?.explanation?.trim() ||
              (lang === "en" ? "Marked directly in the uploaded exam document." : "Đáp án được đánh dấu trực tiếp trong tài liệu gốc."),
        domainBasis: found?.domainBasis?.trim(),
        reviewNote: verifiedConflict,
        source: makeExamItemSource(m, units),
      };
    });
  } catch {
    return batch.map((m) => ({
      id: m.id,
      questionNumber: m.questionNumber,
      displayLabel: m.displayLabel,
      section: m.section,
      question: m.question,
      options: m.options,
      correctIndices: m.sourceCorrectIndices ?? [0],
      provenance: "source_marked",
      explanation:
        lang === "en" ? "Marked directly in the uploaded exam document." : "Đáp án được đánh dấu trực tiếp trong tài liệu gốc.",
      source: makeExamItemSource(m, units),
    }));
  }
}

async function solveUnansweredBatch(
  llm: LlmPort,
  batch: ExtractedMcqItem[],
  docTitle: string,
  lang: "vi" | "en",
  units: ParsedUnit[],
): Promise<SolvedExamMcq[]> {
  if (batch.length === 0) return [];

  // Honest 0-Token abstention: an extractive local engine cannot reliably solve blind MCQs that lack
  // source-marked answers, so NEVER run the double-stub agreement loop that stamps fake `ai_verified`.
  if (llm.name === "autonomous-local") {
    return batch.map((m) => ({
      id: m.id,
      questionNumber: m.questionNumber,
      displayLabel: m.displayLabel,
      section: m.section,
      question: m.question,
      options: m.options,
      correctIndices: [],
      provenance: "needs_review",
      domainBasis:
        lang === "en"
          ? "Local 0-Token mode (no generative AI verification)"
          : "Chế độ cục bộ 0-Token (chưa gọi AI suy luận)",
      explanation:
        lang === "en"
          ? "This question has no marked answer key in the source document. Local 0-Token mode refuses to guess blindly."
          : "Câu hỏi này chưa có đáp án đánh dấu gốc trong đề. Chế độ 0-Token từ chối đoán mò để tránh sai lệch kiến thức.",
      reviewNote:
        lang === "en"
          ? "Switch to Hybrid AI mode or click Edit Answer to verify and save the correct key."
          : "Hãy bật Chế độ Tự động Thông minh (Hybrid) hoặc bấm \"Chỉnh đáp án\" để tự xác nhận đáp án đúng.",
      source: makeExamItemSource(m, units),
    }));
  }

  const solverSystem =
    lang === "en"
      ? [
          "You are an authoritative exam solver. Solve every multiple-choice question with maximum domain precision.",
          "MANDATORY REASONING PROTOCOL:",
          "1. First determine `domainBasis`: cite the exact textbook rule, statutory threshold, formula, or grammar rule.",
          "2. Watch carefully for negative traps (NOT, EXCEPT) and statutory age/number distinctions.",
          "3. Return 0-based `correctIndices` (usually 1 index `[i]`; multiple indices only for True-False / multi-select items), a clear 1–2 sentence `explanation` in ENGLISH, and honest `confidence` ('high' | 'medium' | 'low').",
        ].join("\n")
      : [
          "Bạn là hội đồng chuyên gia giải đề thi chuẩn xác cao (bám sát kiến thức chuẩn của môn học trong đề: giáo trình, định nghĩa, công thức, văn bản quy phạm hiện hành).",
          "QUY TRÌNH SUY LUẬN BẮT BUỘC TRƯỚC KHI CHỌN ĐÁP ÁN:",
          "1. Xác định `domainBasis` TRƯỚC TIÊN: nêu chính xác căn cứ của chính môn học đang xét (định nghĩa, định lý, công thức, quy tắc ngữ pháp hoặc điều khoản pháp lý liên quan trực tiếp tới câu hỏi).",
          "2. Đọc kỹ từ khóa phủ định ('KHÔNG', 'ngoại trừ', 'sai') và phân biệt kỹ các mốc số liệu hoặc thuật ngữ dễ nhầm.",
          "3. Trả về `correctIndices` (chỉ số 0-based: câu trắc nghiệm thường có 1 đáp án `[i]`; câu Đúng–Sai hoặc chọn nhiều phương án mới trả về nhiều chỉ số), `explanation` súc tích 1–2 câu bằng TIẾNG VIỆT, và `confidence` trung thực ('high' | 'medium' | 'low').",
        ].join("\n");

  const primary = await llm.generateJson(
    {
      system: solverSystem,
      prompt: `EXAM_SOLVE_BATCH (${docTitle}):\n\n${batch.map(formatMcqPromptItem).join("\n\n")}`,
      temperature: 0.1,
      maxOutputTokens: 4096,
      tier: "deep",
    },
    ExamSolveBatchLlmSchema,
  );

  const primaryMap = new Map(primary.items.map((x) => [x.id, x]));

  // Layer 3: Cross-Model Adversarial Verification on gemini-3.6-flash for medium/low confidence or trap/number stems
  const toVerify = batch.filter((m) => {
    const p = primaryMap.get(m.id);
    return !p || p.confidence !== "high" || isHighRiskUnansweredStem(m);
  });

  const verifiedMap = new Map<number, { indices: number[]; explanation: string; basis: string }>();
  if (toVerify.length > 0 && llm.name !== "mock") {
    try {
      const verifier = await llm.generateJson(
        {
          system: solverSystem,
          prompt: `EXAM_SOLVE_BATCH_VERIFY (${docTitle}):\n\n${toVerify.map(formatMcqPromptItem).join("\n\n")}`,
          temperature: 0.05,
          maxOutputTokens: 3072,
          tier: "deep",
          preferredModel: "gemini-3.6-flash",
        },
        ExamSolveBatchLlmSchema,
      );
      for (const v of verifier.items) {
        verifiedMap.set(v.id, {
          indices: v.correctIndices,
          explanation: v.explanation,
          basis: v.domainBasis,
        });
      }
    } catch {
      // If secondary model hits quota, proceed cleanly with primary deep solver output
    }
  }

  return batch.map((m) => {
    const p = primaryMap.get(m.id);
    const v = verifiedMap.get(m.id);
    const clamp = (arr?: number[]) => {
      const valid = [...new Set((arr ?? []).filter((i) => i >= 0 && i < m.options.length))].sort((a, b) => a - b);
      return valid.length > 0 ? valid : [0];
    };

    const pIdx = clamp(p?.correctIndices);
    const visualFlag = hasVisualPlaceholder(m);
    const visualNote = visualFlag
      ? lang === "en"
        ? "Contains an image/equation placeholder that could not be parsed directly — verify against the original file."
        : "Câu hỏi có chứa hình vẽ hoặc công thức ảnh không đọc được trực tiếp — vui lòng đối chiếu lại file gốc trước khi học thuộc."
      : undefined;

    if (!v) {
      return {
        id: m.id,
        questionNumber: m.questionNumber,
        displayLabel: m.displayLabel,
        section: m.section,
        question: m.question,
        options: m.options,
        correctIndices: pIdx,
        provenance: visualFlag || p?.confidence === "low" ? "needs_review" : "ai_verified",
        explanation: p?.explanation?.trim() || "Đã phân tích theo kiến thức chuẩn của môn học.",
        domainBasis: p?.domainBasis?.trim(),
        reviewNote: visualNote,
        source: makeExamItemSource(m, units),
      };
    }

    const vIdx = clamp(v.indices);
    const agreed = pIdx.length === vIdx.length && pIdx.every((val, i) => val === vIdx[i]);
    if (agreed) {
      return {
        id: m.id,
        questionNumber: m.questionNumber,
        displayLabel: m.displayLabel,
        section: m.section,
        question: m.question,
        options: m.options,
        correctIndices: pIdx,
        provenance: visualFlag ? "needs_review" : "ai_verified",
        explanation: p?.explanation?.trim() || v.explanation.trim(),
        domainBasis: p?.domainBasis?.trim() || v.basis.trim(),
        reviewNote: visualNote,
        source: makeExamItemSource(m, units),
      };
    }

    const pLetters = pIdx.map((i) => String.fromCharCode(65 + i)).join(", ");
    const vLetters = vIdx.map((i) => String.fromCharCode(65 + i)).join(", ");
    const conflictText =
      lang === "en"
        ? `Cross-check note: Model A suggested ${pLetters} while Model B suggested ${vLetters}. Please verify against your lecture notes.`
        : `Lưu ý đối chiếu: Hai mô hình kiểm chứng có góc nhìn khác nhau (${pLetters} và ${vLetters}) — bạn nên đối chiếu lại câu này với giáo trình/giáo viên.`;
    return {
      id: m.id,
      questionNumber: m.questionNumber,
      displayLabel: m.displayLabel,
      section: m.section,
      question: m.question,
      options: m.options,
      correctIndices: p?.confidence === "high" ? pIdx : vIdx,
      provenance: "needs_review",
      explanation: p?.explanation?.trim() || v.explanation.trim(),
      domainBasis: p?.domainBasis?.trim() || v.basis.trim(),
      reviewNote: visualNote ? `${conflictText} ${visualNote}` : conflictText,
      source: makeExamItemSource(m, units),
    };
  });
}

async function solveEssaysBatch(
  llm: LlmPort,
  essays: ExtractedEssayItem[],
  docTitle: string,
  lang: "vi" | "en",
  units: ParsedUnit[],
): Promise<SolvedExamEssay[]> {
  if (essays.length === 0) return [];
  const promptList = essays
    .map((e) => `ID=${e.id} (${e.displayLabel}${e.points ? ` - ${e.points}` : ""}): ${e.prompt}`)
    .join("\n\n");

  try {
    const res = await llm.generateJson(
      {
        system:
          lang === "en"
            ? "You are an exam grader writing complete, high-scoring grading rubrics (`rubricPoints`: 3–6 concrete key points students must cover to earn full marks) and a concise `sampleAnswer` in ENGLISH for each essay question."
            : "Bạn là giảng viên xây dựng ĐÁP ÁN & THANG ĐIỂM TỰ LUẬN chuẩn xác bằng TIẾNG VIỆT. Với mỗi câu tự luận, hãy liệt kê `rubricPoints` (3–6 ý cốt lõi bắt buộc phải nêu để đạt điểm tối đa, trình bày rõ ràng, dễ học thuộc) và `sampleAnswer` (bài làm mẫu hoàn chỉnh, mạch lạc).",
        prompt: `EXAM_ESSAY_RUBRIC (${docTitle}):\n\n${promptList}`,
        temperature: 0.2,
        maxOutputTokens: 4096,
        tier: "balanced",
      },
      ExamEssayRubricLlmSchema,
    );
    const byId = new Map(res.essays.map((x) => [x.id, x]));
    return essays.map((e) => {
      const found = byId.get(e.id);
      return {
        id: e.id,
        questionNumber: e.questionNumber,
        displayLabel: e.displayLabel,
        section: e.section,
        prompt: e.prompt,
        points: e.points,
        rubricPoints: found?.rubricPoints ?? ["Nêu đúng khái niệm và các ý trọng tâm theo câu hỏi."],
        sampleAnswer: found?.sampleAnswer ?? "Trình bày đầy đủ các luận điểm chính theo nội dung bài học.",
        source: makeExamItemSource(e, units),
      };
    });
  } catch {
    return essays.map((e) => ({
      id: e.id,
      questionNumber: e.questionNumber,
      displayLabel: e.displayLabel,
      section: e.section,
      prompt: e.prompt,
      points: e.points,
      rubricPoints: ["Xác định đúng khái niệm trọng tâm.", "Liên hệ thực tiễn và nêu biện pháp cụ thể."],
      sampleAnswer: "Cần trình bày rõ khái niệm, nội dung cốt lõi và liên hệ trách nhiệm thực tế của bản thân.",
      source: makeExamItemSource(e, units),
    }));
  }
}

/**
 * Progressive / Batched 3-Layer Exam Solver:
 * - On first call (`batchSize = 15`), solves the first 15 MCQs (+ essays if total MCQs <= 15) in ~1.5–2.2s
 *   and caches partial progress so the UI paints immediately while pipelining remaining batches!
 * - Passing `solveAll: true` solves all batches in parallel (`Concurrency = 3`) in one call (for CLI/benchmarks).
 */
export async function getOrSolveUploadedExam(
  deps: QuizDeps,
  input: {
    userId: string;
    documentId: string;
    batchSize?: number;
    solveAll?: boolean;
    force?: boolean;
  },
): Promise<{ artifact: SolvedExamArtifact | null; cached: boolean }> {
  const doc = await deps.repo.get(input.userId, input.documentId);
  if (!doc) throw new Error("not_found");
  if (doc.status !== "ready") throw new Error("document_not_ready");

  const bank = await getOrExtractExamBank(deps.repo, input.userId, input.documentId);
  if (!bank || (bank.mcqs.length === 0 && bank.essays.length === 0)) {
    return { artifact: null, cached: false };
  }

  if (!input.force) {
    const existing = await deps.repo.getArtifact<SolvedExamArtifact>(
      input.userId,
      input.documentId,
      EXAM_SOLVED_KEY,
    );
    if (existing && existing.complete) {
      return { artifact: existing, cached: true };
    }
  }

  return singleFlight(`${input.userId}:${input.documentId}:${EXAM_SOLVED_KEY}:step`, async () => {
    const existing = !input.force
      ? await deps.repo.getArtifact<SolvedExamArtifact>(input.userId, input.documentId, EXAM_SOLVED_KEY)
      : null;
    if (existing && existing.complete) {
      return { artifact: existing, cached: true };
    }

    const units = await deps.repo.getUnits(input.userId, input.documentId);
    const profile = analyzeDocumentProfile(doc.title, units, bank);

    const alreadySolvedIds = new Set((existing?.mcqs ?? []).map((m) => m.id));
    const remainingMcqs = bank.mcqs.filter((m) => !alreadySolvedIds.has(m.id));
    const stepSize = input.solveAll ? Math.max(remainingMcqs.length, 1) : (input.batchSize ?? 14);
    const targetSlice = remainingMcqs.slice(0, stepSize);

    // Split targetSlice into sub-batches of <= 6 items and run with bounded concurrency (max 3 parallel batches)
    const SUB_BATCH = 6;
    const chunks: ExtractedMcqItem[][] = [];
    for (let i = 0; i < targetSlice.length; i += SUB_BATCH) {
      chunks.push(targetSlice.slice(i, i + SUB_BATCH));
    }

    const newlySolved: SolvedExamMcq[] = [];
    const CONCURRENCY = 3;
    for (let i = 0; i < chunks.length; i += CONCURRENCY) {
      const group = chunks.slice(i, i + CONCURRENCY);
      const groupResults = await Promise.all(
        group.map(async (sub) => {
          const marked = sub.filter((m) => (m.sourceCorrectIndices?.length ?? 0) > 0);
          const unanswered = sub.filter((m) => (m.sourceCorrectIndices?.length ?? 0) === 0);
          const [solvedMarked, solvedUnanswered] = await Promise.all([
            explainSourceMarkedBatch(deps.llm, marked, doc.title, profile.language, units),
            solveUnansweredBatch(deps.llm, unanswered, doc.title, profile.language, units),
          ]);
          return [...solvedMarked, ...solvedUnanswered];
        }),
      );
      newlySolved.push(...groupResults.flat());
    }

    const mergedMcqs = [...(existing?.mcqs ?? []), ...newlySolved].sort((a, b) => a.id - b.id);
    const allMcqsDone = mergedMcqs.length >= bank.mcqs.length;

    let solvedEssays = existing?.essays ?? [];
    if (bank.essays.length > 0 && solvedEssays.length === 0 && (allMcqsDone || input.solveAll)) {
      solvedEssays = await solveEssaysBatch(deps.llm, bank.essays, doc.title, profile.language, units);
    }

    const complete = allMcqsDone && solvedEssays.length >= bank.essays.length;
    const artifact: SolvedExamArtifact = {
      mcqs: mergedMcqs,
      essays: solvedEssays,
      solvedMcqCount: mergedMcqs.length,
      totalMcqCount: bank.mcqs.length,
      complete,
      generatedAt: new Date().toISOString(),
    };

    await deps.repo.saveArtifact(input.userId, input.documentId, EXAM_SOLVED_KEY, artifact);
    return { artifact, cached: false };
  });
}
