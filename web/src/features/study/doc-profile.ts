import type { ParsedUnit } from "@/features/documents/types";

export type DocLanguage = "en" | "vi";
export type DocContentKind =
  | "exam_or_practice"
  | "code_or_technical"
  | "formula_or_quantitative"
  | "legal_or_contract"
  | "general_study";

export interface DocumentProfile {
  language: DocLanguage;
  contentKind: DocContentKind;
}

const VI_DIACRITIC_RE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi;
const EN_STOPWORD_RE = /\b(the|and|that|with|from|this|have|will|for|are|was|were|which|their|about|please|choose|best|answer|following|question)\b/gi;

const EXAM_TITLE_RE = /\b(toeic|ielts|toefl|sat|gmat|gre|exam|practice\s*test|mock\s*test|quiz|worksheet|part\s*[1-7]|de\s*thi|bai\s*tap|trac\s*nghiem)\b/i;
const EXAM_BODY_RE = /(\([A-D]\)\s*\S+|\b[A-D]\.\s+\S+|directions:\s|incomplete\s+sentences|reading\s+comprehension|choose\s+the\s+(best|correct)\s+(word|answer)|questions?\s+\d+\s*[-–]\s*\d+|refer\s+to\s+the\s+following)/gi;

const CODE_RE = /(\b(function|const|let|var|interface|async|await|import|export|return|class|SELECT|FROM|WHERE|def\s+\w+)\b|=>|```)/g;
const FORMULA_RE = /(\b(NPV|IRR|WACC|MSE|RMSE|GDP|CPI|ROI|p-value|sigma|derivative|integral|matrix|phương\s*trình|công\s*thức|định\s*lý|đạo\s*hàm|tích\s*phân)\b|[=≈≤≥∑∫√]\s*[-+0-9a-zA-Z(])/gi;
const LEGAL_RE = /\b(hợp\s*đồng|bên\s*a|bên\s*b|điều\s*khoản|nghĩa\s*vụ|quyền\s*lợi|bồi\s*thường|chấm\s*dứt|luật\s*số|nghị\s*định|agreement|contract|hereby|liability|clause|whereas|party\s+a|party\s+b)\b/gi;

export function detectDocumentLanguage(title: string, sampleText: string): DocLanguage {
  const combined = `${title}\n${sampleText.slice(0, 6000)}`;
  const letters = (combined.match(/\p{L}/gu) ?? []).length;
  if (letters === 0) return "vi";

  const viMarks = (combined.match(VI_DIACRITIC_RE) ?? []).length;
  const viRatio = viMarks / letters;

  // Vietnamese text normally has 8%–25% diacritic characters; pure English has ~0%.
  if (viRatio >= 0.025) return "vi";

  const enStops = (combined.match(EN_STOPWORD_RE) ?? []).length;
  if (enStops >= 4 || viMarks <= 3) return "en";

  return "vi";
}

export function detectContentKind(title: string, sampleText: string): DocContentKind {
  const sample = sampleText.slice(0, 8000);
  const examMatches = (sample.match(EXAM_BODY_RE) ?? []).length;
  if (EXAM_TITLE_RE.test(title) || examMatches >= 5) {
    return "exam_or_practice";
  }

  const legalMatches = (sample.match(LEGAL_RE) ?? []).length;
  if (LEGAL_RE.test(title) || legalMatches >= 4) {
    return "legal_or_contract";
  }

  const codeMatches = (sample.match(CODE_RE) ?? []).length;
  if (codeMatches >= 8) {
    return "code_or_technical";
  }

  const formulaMatches = (sample.match(FORMULA_RE) ?? []).length;
  if (formulaMatches >= 5) {
    return "formula_or_quantitative";
  }

  return "general_study";
}

export function analyzeDocumentProfile(title: string, units: ParsedUnit[]): DocumentProfile {
  const sampleText = units
    .slice(0, 12)
    .map((u) => `${u.label}\n${u.text.slice(0, 1000)}`)
    .join("\n\n");

  return {
    language: detectDocumentLanguage(title, sampleText),
    contentKind: detectContentKind(title, sampleText),
  };
}

export function domainGuidance(profile: DocumentProfile): string {
  const { language: lang, contentKind: kind } = profile;
  if (lang === "en") {
    switch (kind) {
      case "exam_or_practice":
        return "DOCUMENT TYPE: English language test / exam / practice worksheet (e.g., TOEIC, IELTS, grammar & reading). NEVER ask meta-questions about test directions, exam formatting, or headers. Focus strictly on the actual English grammar points, vocabulary, collocations, and reading comprehension facts tested in the passages.";
      case "code_or_technical":
        return "DOCUMENT TYPE: Technical / software engineering documentation. Preserve exact code syntax, identifiers, APIs, and ask applied technical or debugging questions.";
      case "formula_or_quantitative":
        return "DOCUMENT TYPE: Quantitative / STEM / Finance material. Preserve exact formulas, variables, thresholds, and test conceptual & quantitative decision rules.";
      case "legal_or_contract":
        return "DOCUMENT TYPE: Legal / contract document. Focus on concrete obligations, rights, deadlines, penalties, and clauses.";
      default:
        return "DOCUMENT TYPE: Academic / study material in English. Focus on core definitions, mechanisms, arguments, and evidence.";
    }
  }

  switch (kind) {
    case "exam_or_practice":
      return "LOẠI TÀI LIỆU: Đề thi / bài tập thực hành. TUYỆT ĐỐI KHÔNG hỏi các câu hình thức về hướng dẫn làm bài, tiêu đề đề thi hay cấu trúc phần thi. Tập trung trực tiếp vào kiến thức, câu hỏi luyện tập, ngữ pháp, từ vựng hoặc bài đọc hiểu thực chất bên trong.";
    case "code_or_technical":
      return "LOẠI TÀI LIỆU: Tài liệu kỹ thuật / lập trình. Giữ nguyên tên hàm, cú pháp, thuật ngữ chuyên ngành và tập trung vào nguyên lý hoạt động, kiến trúc và ứng dụng thực tế.";
    case "formula_or_quantitative":
      return "LOẠI TÀI LIỆU: Tài liệu định lượng / công thức (Toán, Lý, Hóa, Tài chính). Giữ chính xác công thức, điều kiện áp dụng, ngưỡng quyết định và ý nghĩa thực tiễn.";
    case "legal_or_contract":
      return "LOẠI TÀI LIỆU: Văn bản pháp lý / hợp đồng. Tập trung vào các điều khoản cốt lõi, quyền và nghĩa vụ của các bên, thời hạn, chi phí và điều kiện chấm dứt/bồi thường.";
    default:
      return "LOẠI TÀI LIỆU: Tài liệu học thuật. Tập trung vào định nghĩa cốt lõi, cơ chế, luận điểm và dẫn chứng thực tế trong bài.";
  }
}

