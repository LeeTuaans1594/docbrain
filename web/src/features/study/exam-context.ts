import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import { EXAM_BANK_ARTIFACT_KEY } from "@/features/documents/service";
import type { ExtractedExamBank } from "@/features/documents/types";
import { EXAM_SOLVED_KEY, type SolvedExamArtifact } from "@/features/quiz/schema";

/**
 * Builds an authoritative Verified Answer Key context from `exam_solved:v1` and `exam_bank`
 * so Summary, Mindmap, Flashcards, and Chat share 100% unified factual truth with the 3-Layer Exam Solver
 * (eliminating cross-tab contradictions where raw unlabeled MCQ options tricked fast-tier summaries).
 */
export async function buildVerifiedExamContext(
  repo: DocumentRepo,
  input: {
    userId: string;
    documentId: string;
    language: "vi" | "en";
    maxChars?: number;
  },
): Promise<string> {
  const maxChars = input.maxChars ?? 6_500;
  const [solved, bank] = await Promise.all([
    repo.getArtifact<SolvedExamArtifact>(input.userId, input.documentId, EXAM_SOLVED_KEY),
    repo.getArtifact<ExtractedExamBank>(input.userId, input.documentId, EXAM_BANK_ARTIFACT_KEY),
  ]);

  const lines: string[] = [];
  let unansweredWithoutKey = 0;

  if (solved && solved.mcqs.length > 0) {
    for (const q of solved.mcqs) {
      if (q.correctIndices.length === 0) {
        unansweredWithoutKey++;
        continue;
      }
      const correctText = q.correctIndices
        .map((idx) => `${String.fromCharCode(65 + idx)}. ${q.options[idx] ?? ""}`.trim())
        .join("; ");
      const basis = q.domainBasis ? ` (${q.domainBasis})` : "";
      lines.push(
        input.language === "en"
          ? `- [${q.displayLabel}] ${q.question} => VERIFIED CORRECT ANSWER: ${correctText}${basis}`
          : `- [${q.displayLabel}] ${q.question} => ĐÁP ÁN ĐÚNG ĐÃ KIỂM CHỨNG: ${correctText}${basis}`,
      );
    }
    if (bank && bank.mcqs.length > solved.mcqs.length) {
      unansweredWithoutKey = bank.mcqs.length - solved.mcqs.length;
    }
  } else if (bank && bank.mcqs.length > 0) {
    for (const q of bank.mcqs) {
      if (q.sourceCorrectIndices && q.sourceCorrectIndices.length > 0) {
        const correctText = q.sourceCorrectIndices
          .map((idx) => `${String.fromCharCode(65 + idx)}. ${q.options[idx] ?? ""}`.trim())
          .join("; ");
        lines.push(
          input.language === "en"
            ? `- [${q.displayLabel}] ${q.question} => SOURCE ANSWER KEY: ${correctText}`
            : `- [${q.displayLabel}] ${q.question} => ĐÁP ÁN GỐC TRONG ĐỀ: ${correctText}`,
        );
      } else {
        unansweredWithoutKey++;
      }
    }
  } else {
    return "";
  }

  if (lines.length === 0 && unansweredWithoutKey === 0) return "";

  const header =
    input.language === "en"
      ? [
          "VERIFIED EXAM ANSWER KEY (MANDATORY GROUND TRUTH — NEVER CONTRADICT THESE ANSWERS):",
          "When summarizing, mapping concepts, or answering questions about exam items below, you MUST strictly use the verified correct answers listed here and NEVER state a distractor option (wrong choice) as fact.",
        ]
      : [
          "BẢNG ĐÁP ÁN ĐỀ THI ĐÃ KIỂM CHỨNG (CHÂN LÝ BẮT BUỘC — TUYỆT ĐỐI KHÔNG MÂU THUẪN):",
          "Khi tóm tắt, lập sơ đồ tư duy, tạo thẻ nhớ hoặc giải thích các câu hỏi trong đề này, BẮT BUỘC dùng đúng đáp án đã kiểm chứng dưới đây; TUYỆT ĐỐI KHÔNG lấy phương án nhiễu (đáp án sai A/B/C/D) viết thành kiến thức đúng.",
        ];

  if (unansweredWithoutKey > 0) {
    header.push(
      input.language === "en"
        ? `NOTE: ${unansweredWithoutKey} multiple-choice items do not have pre-marked answers in raw passages; never guess a random distractor option as a factual claim.`
        : `LƯU Ý: Còn ${unansweredWithoutKey} câu trắc nghiệm chưa đánh dấu sẵn trong văn bản thô; tuyệt đối không chọn bừa phương án nhiễu làm khẳng định nếu chưa chắc chắn căn cứ.`,
    );
  }

  let body = header.join("\n") + "\n";
  for (const line of lines) {
    if (body.length + line.length + 2 > maxChars) break;
    body += `${line}\n`;
  }
  return body.trim();
}

