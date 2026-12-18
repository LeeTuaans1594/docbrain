import archetypeWeights from "./archetype-weights.json";
import type { ExtractedExamBank, ParsedUnit } from "@/features/documents/types";

export type DocLanguage = "en" | "vi";

export type DocArchetype =
  | "exam_questions"
  | "textbook_monograph"
  | "lecture_slides"
  | "stem_technical"
  | "policy_handbook"
  | "study_notes";

export type DocContentKind =
  | "exam_or_practice"
  | "code_or_technical"
  | "formula_or_quantitative"
  | "legal_or_contract"
  | "general_study";

export interface DocumentProfile {
  language: DocLanguage;
  archetype: DocArchetype;
  contentKind: DocContentKind;
  hasSourceAnswers: boolean;
  questionCount: number;
}

const VI_DIACRITIC_RE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi;
const EN_STOPWORD_RE =
  /\b(the|and|that|with|from|this|have|will|for|are|was|were|which|their|about|please|choose|best|answer|following|question)\b/gi;

const EXAM_TITLE_RE =
  /\b(toeic|ielts|toefl|sat|gmat|gre|exam|practice\s*test|mock\s*test|quiz|worksheet|part\s*[1-7]|đề\s*cương|de\s*cuong|đề\s*thi|de\s*thi|bài\s*tập|bai\s*tap|trắc\s*nghiệm|trac\s*nghiem|ôn\s*tập|on\s*tap|kiểm\s*tra|kiem\s*tra)\b/i;
const EXAM_BODY_RE =
  /(\([A-D]\)\s*\S+|\b[A-D]\.\s+\S+|\bcâu\s+\d+\s*[.:)]|directions:\s|incomplete\s+sentences|reading\s+comprehension|choose\s+the\s+(best|correct)\s+(word|answer)|questions?\s+\d+\s*[-–]\s*\d+|refer\s+to\s+the\s+following)/gi;

const CODE_RE =
  /(\b(function|const|let|var|interface|async|await|import|export|return|class|SELECT|FROM|WHERE|def\s+\w+)\b|=>|```)/g;
const FORMULA_RE =
  /(\b(NPV|IRR|WACC|MSE|RMSE|GDP|CPI|ROI|p-value|sigma|derivative|integral|matrix|phương\s*trình|công\s*thức|định\s*lý|đạo\s*hàm|tích\s*phân)\b|[=≈≤≥∑∫√]\s*[-+0-9a-zA-Z(])/gi;
const LEGAL_OR_POLICY_RE =
  /\b(hợp\s*đồng|bên\s*a|bên\s*b|điều\s*khoản|nghĩa\s*vụ|quyền\s*lợi|bồi\s*thường|chấm\s*dứt|luật\s*số|nghị\s*định|hướng\s*dẫn|quy\s*trình|thủ\s*tục|hồ\s*sơ|biểu\s*mẫu|thông\s*tin\s*cơ\s*sở|bước\s*\d+|quy\s*định|agreement|contract|hereby|liability|clause|whereas|party\s+a|party\s+b|procedure|guideline|checklist)\b/gi;

const STEP_MARKER_RE =
  /(\bbước\s*\d+|\bstep\s*\d+|\bhồ\s*sơ|\bbiểu\s*mẫu|\bthủ\s*tục|\bquy\s*trình|\bchecklist|\bdeadline|\bthời\s*hạn)/gi;

/**
 * M1-Archetype: Predicts structural document archetype in <0.1ms using trained 8-feature
 * Logistic Regression weights (`archetype-weights.json`, 97.13% Test Macro-F1 on disjoint families).
 */
export function predictStructuralArchetype(
  units: ParsedUnit[],
  sampleText: string,
): { archetype: DocArchetype; probability: number } {
  const nUnits = Math.max(units.length, 1);
  const totalChars = units.reduce((s, u) => s + u.text.length, 0);
  const avgChars = totalChars / nUnits;
  const wordCount = Math.max((sampleText.match(/[\p{L}\p{N}]+/gu) ?? []).length, 1);
  const per100Words = 100 / wordCount;

  const slideCount = units.filter((u) => /^Slide\s+\d+/i.test(u.label)).length;
  const qStems = (sampleText.match(/\b(?:câu|question)\s+\d+[.:)]/gi) ?? []).length;
  const optPrefixes = (sampleText.match(/(?:^|\s)[A-D][.)]\s+\S+/gm) ?? []).length;
  const codeHits = (sampleText.match(CODE_RE) ?? []).length;
  const mathHits = (sampleText.match(FORMULA_RE) ?? []).length;
  const stepHits = (sampleText.match(STEP_MARKER_RE) ?? []).length;

  const feats = [
    Math.min(1, nUnits / 35),
    Math.min(1, avgChars / 2400),
    slideCount / nUnits,
    Math.min(1, (qStems * per100Words) / 3.5),
    Math.min(1, (optPrefixes * per100Words) / 8.0),
    Math.min(1, (codeHits * per100Words) / 4.5),
    Math.min(1, (mathHits * per100Words) / 3.5),
    Math.min(1, (stepHits * per100Words) / 3.0),
  ];

  const logits = archetypeWeights.classes.map((_, cIdx) => {
    const row = archetypeWeights.coef[cIdx]!;
    let dot = archetypeWeights.intercept[cIdx] ?? 0;
    for (let i = 0; i < feats.length; i++) {
      dot += (row[i] ?? 0) * feats[i]!;
    }
    return dot;
  });

  const maxL = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - maxL));
  const sumE = exps.reduce((a, b) => a + b, 0) || 1;
  const probs = exps.map((e) => e / sumE);

  let bestIdx = 0;
  for (let i = 1; i < probs.length; i++) {
    if (probs[i]! > probs[bestIdx]!) bestIdx = i;
  }

  return {
    archetype: (archetypeWeights.classes[bestIdx] as DocArchetype) ?? "textbook_monograph",
    probability: Math.round(probs[bestIdx]! * 10000) / 10000,
  };
}

export function detectDocumentLanguage(title: string, sampleText: string): DocLanguage {
  const combined = `${title}\n${sampleText.slice(0, 6000)}`;
  const letters = (combined.match(/\p{L}/gu) ?? []).length;
  if (letters === 0) return "vi";

  const viMarks = (combined.match(VI_DIACRITIC_RE) ?? []).length;
  const viRatio = viMarks / letters;

  if (viRatio >= 0.025) return "vi";

  const enStops = (combined.match(EN_STOPWORD_RE) ?? []).length;
  if (enStops >= 4 || viMarks <= 3) return "en";

  return "vi";
}

export function detectContentKind(title: string, sampleText: string): DocContentKind {
  const sample = sampleText.slice(0, 10_000);
  const examMatches = (sample.match(EXAM_BODY_RE) ?? []).length;
  if (EXAM_TITLE_RE.test(title) || examMatches >= 5) {
    return "exam_or_practice";
  }

  const codeMatches = (sample.match(CODE_RE) ?? []).length;
  if (codeMatches >= 8) {
    return "code_or_technical";
  }

  const formulaMatches = (sample.match(FORMULA_RE) ?? []).length;
  if (formulaMatches >= 5) {
    return "formula_or_quantitative";
  }

  const legalMatches = (sample.match(LEGAL_OR_POLICY_RE) ?? []).length;
  if (LEGAL_OR_POLICY_RE.test(title) || legalMatches >= 4) {
    return "legal_or_contract";
  }

  return "general_study";
}

export function analyzeDocumentProfile(
  title: string,
  units: ParsedUnit[],
  examBank?: ExtractedExamBank,
): DocumentProfile {
  const sampleText = units
    .slice(0, 14)
    .map((u) => `${u.label}\n${u.text.slice(0, 1000)}`)
    .join("\n\n");

  const language = detectDocumentLanguage(title, sampleText);
  const questionCount = (examBank?.mcqs.length ?? 0) + (examBank?.essays.length ?? 0);
  const hasSourceAnswers = (examBank?.answeredCount ?? 0) > 0;

  let contentKind = detectContentKind(title, sampleText);
  if (questionCount >= 3) {
    contentKind = "exam_or_practice";
  }

  let archetype: DocArchetype = "textbook_monograph";
  const isSlideDeck =
    units.length >= 3 && units.filter((u) => /^Slide\s+\d+/i.test(u.label)).length >= Math.ceil(units.length * 0.6);
  const totalChars = units.reduce((s, u) => s + u.text.length, 0);

  const mlArch = predictStructuralArchetype(units, sampleText);

  if (contentKind === "exam_or_practice" || questionCount >= 3) {
    archetype = "exam_questions";
  } else if (isSlideDeck) {
    archetype = "lecture_slides";
  } else if (contentKind === "code_or_technical" || contentKind === "formula_or_quantitative") {
    // Distinguish genuine STEM technical docs from long prose textbooks that merely mention a few SQL/math terms
    archetype =
      mlArch.archetype === "textbook_monograph" && mlArch.probability >= 0.72 && units.length >= 8
        ? "textbook_monograph"
        : "stem_technical";
  } else if (contentKind === "legal_or_contract") {
    archetype = "policy_handbook";
  } else if (mlArch.probability >= 0.68) {
    archetype = mlArch.archetype;
  } else if (units.length <= 3 && totalChars < 4500) {
    archetype = "study_notes";
  } else {
    archetype = "textbook_monograph";
  }

  return {
    language,
    archetype,
    contentKind,
    hasSourceAnswers,
    questionCount,
  };
}

export function domainGuidance(profile: DocumentProfile): string {
  const { language: lang, archetype } = profile;
  if (lang === "en") {
    switch (archetype) {
      case "exam_questions":
        return "DOCUMENT TYPE: Exam / question bank / practice test (e.g., TOEIC, IELTS, university exam). NEVER ask meta-questions about test directions or headers. Synthesize the exact domain rules, grammar, thresholds, distinctions, and facts required to answer every question in this exam accurately.";
      case "stem_technical":
        return "DOCUMENT TYPE: STEM / software / quantitative material. Preserve exact syntax, formulas, APIs, variable conditions, and common edge-case pitfalls.";
      case "policy_handbook":
        return "DOCUMENT TYPE: Policy / administrative guide / contract. Focus on concrete action steps, required fields/documents, obligations, deadlines, and clauses.";
      case "lecture_slides":
        return "DOCUMENT TYPE: Lecture slide deck. Connect terse slide bullets into coherent explanations with clear cause-effect mechanisms.";
      default:
        return "DOCUMENT TYPE: Academic textbook / study notes in English. Focus on core definitions, mechanisms, arguments, and cited evidence across all sections.";
    }
  }

  switch (archetype) {
    case "exam_questions":
      return "LOẠI TÀI LIỆU: Đề cương ôn tập / Đề thi trắc nghiệm & tự luận. TUYỆT ĐỐI KHÔNG nói chung chung hay hỏi về hình thức đề thi. Phải hệ thống hóa ĐẦY ĐỦ toàn bộ quy tắc, mốc số liệu/độ tuổi/điều luật, dấu hiệu phân biệt các đáp án nhiễu và dàn ý tự luận để người học đọc xong có thể tự giải đúng gần như 100% các câu hỏi trong đề.";
    case "stem_technical":
      return "LOẠI TÀI LIỆU: Kỹ thuật / Lập trình / Toán - Tài chính định lượng. Giữ chính xác công thức, tên hàm/cú pháp, ý nghĩa từng biến số, điều kiện áp dụng và lỗi sai thường gặp.";
    case "policy_handbook":
      return "LOẠI TÀI LIỆU: Hướng dẫn quy trình / Thủ tục hành chính / Hợp đồng pháp lý. Hệ thống hóa thành các bước thực hiện tuần tự (Checklist thao tác), hồ sơ/thông tin bắt buộc, thời hạn và lưu ý tránh sai sót.";
    case "lecture_slides":
      return "LOẠI TÀI LIỆU: Slide bài giảng. Kết nối các ý gạch đầu dòng ngắn gọn trên slide thành kiến thức mạch lạc, giải thích rõ bản chất và mối liên hệ giữa các phần.";
    default:
      return "LOẠI TÀI LIỆU: Giáo trình / Tài liệu học thuật. Tập trung vào khái niệm cốt lõi, cơ chế hoạt động, luận điểm chính và dẫn chứng xác thực xuyên suốt toàn bộ tài liệu.";
  }
}
