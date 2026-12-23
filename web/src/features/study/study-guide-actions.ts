"use server";

import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { resolveCategoryMeta, type DocumentClassification } from "@/features/classification/classifier";
import {
  EXAM_SOLVED_KEY,
  QUIZ_HISTORY_KEY,
  type QuizArtifact,
  type QuizHistoryArtifact,
  type SolvedExamArtifact,
} from "@/features/quiz/schema";
import type { SummaryArtifact } from "@/features/summary/schema";
import type { FlashcardArtifact } from "@/features/flashcards/schema";
import { shortCiteLabel } from "@/features/chat/citations";

const STUDY_NOTES_KEY = "study_notes" as const;

export interface StudyNotesArtifact {
  content: string;
  updatedAt: string;
}

export async function getStudyNoteAction(documentId: string): Promise<string> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const note = await deps.repo.getArtifact<StudyNotesArtifact>(userId, documentId, STUDY_NOTES_KEY);
    return note?.content ?? "";
  } catch {
    return "";
  }
}

export async function saveStudyNoteAction(
  documentId: string,
  content: string,
): Promise<{ ok: true; updatedAt: string } | { ok: false; error: string }> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const updatedAt = new Date().toISOString();
    await deps.repo.saveArtifact(userId, documentId, STUDY_NOTES_KEY, {
      content: content.trim(),
      updatedAt,
    } satisfies StudyNotesArtifact);
    return { ok: true, updatedAt };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "study.save_note_failed", { code });
    return { ok: false, error: "Không thể lưu ghi chú." };
  }
}

export async function appendStudyNoteAction(
  documentId: string,
  entry: string,
): Promise<{ ok: true; content: string } | { ok: false; error: string }> {
  const clean = entry.trim();
  if (!clean) return { ok: false, error: "Nội dung ghi chú rỗng." };
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const prev = await deps.repo.getArtifact<StudyNotesArtifact>(userId, documentId, STUDY_NOTES_KEY);
    const prevText = prev?.content?.trim() ?? "";
    const content = prevText ? `${prevText}\n\n---\n${clean}` : clean;
    await deps.repo.saveArtifact(userId, documentId, STUDY_NOTES_KEY, {
      content,
      updatedAt: new Date().toISOString(),
    } satisfies StudyNotesArtifact);
    return { ok: true, content };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "study.append_note_failed", { code });
    return { ok: false, error: "Không thể ghim vào ghi chú." };
  }
}

const PROVENANCE_LABEL: Record<string, string> = {
  source_marked: "Đáp án gốc trong đề",
  ai_verified: "AI giải & kiểm chứng",
  user_verified: "Đáp án bạn đã tự xác nhận",
  needs_review: "Lưu ý đối chiếu",
};

function isNewerThan(truthIso: string | undefined, artifactIso: string | undefined): boolean {
  if (!truthIso || !artifactIso) return false;
  const t = new Date(truthIso).getTime();
  const a = new Date(artifactIso).getTime();
  return Number.isFinite(t) && Number.isFinite(a) && t > a;
}

/**
 * F20: Compiles all cached AI artifacts, solved uploaded exam, personal notes, weak-spot diagnosis,
 * concepts, flashcards, and outline into a clean, downloadable Markdown Study Guide.
 */
export async function compileStudyGuideAction(
  documentId: string,
): Promise<
  | { ok: true; markdown: string; fileName: string; docTitle: string; hasStaleArtifacts: boolean }
  | { ok: false; error: string }
> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const doc = await deps.repo.get(userId, documentId);
    if (!doc) return { ok: false, error: "Không tìm thấy tài liệu." };

    const units = await deps.repo.getUnits(userId, documentId);
    const artifacts = doc.progress.artifacts ?? {};

    const cls = artifacts["classification"] as DocumentClassification | undefined;
    const catMeta = cls ? resolveCategoryMeta(cls) : null;
    const notes = artifacts[STUDY_NOTES_KEY] as StudyNotesArtifact | undefined;
    const quizHistory = artifacts[QUIZ_HISTORY_KEY] as QuizHistoryArtifact | undefined;
    const solvedMeta = artifacts[EXAM_SOLVED_KEY] as SolvedExamArtifact | undefined;
    const sumDetailed = artifacts["summary:detailed"] as SummaryArtifact | undefined;
    const sumSection = artifacts["summary:section"] as SummaryArtifact | undefined;
    const sumBrief = artifacts["summary:brief"] as SummaryArtifact | undefined;
    const fcMeta = artifacts["flashcards"] as FlashcardArtifact | undefined;
    const truthAt = solvedMeta?.updatedAt;
    const hasStaleArtifacts =
      isNewerThan(truthAt, sumDetailed?.generatedAt) ||
      isNewerThan(truthAt, sumSection?.generatedAt) ||
      isNewerThan(truthAt, sumBrief?.generatedAt) ||
      isNewerThan(truthAt, fcMeta?.generatedAt);

    const lines: string[] = [
      `# 📘 ĐỀ CƯƠNG ÔN TẬP: ${doc.title}`,
      ``,
      `> **Biên soạn tự động bởi DocBrain AI** · Ngày xuất: ${new Date().toLocaleDateString("vi-VN")}`,
      catMeta ? `> **Chủ đề:** ${catMeta.icon} ${catMeta.label}` : `> **Số phần/trang:** ${units.length}`,
      quizHistory
        ? `> **Độ chính xác Quiz:** ${quizHistory.masteryPercentage}% (${quizHistory.attempts.length} lượt làm bài)`
        : ``,
      hasStaleArtifacts
        ? `> ⚠️ **Lưu ý đồng bộ:** Đáp án đề đã được chỉnh sửa thủ công sau khi tạo Tóm tắt/Thẻ nhớ — hãy bấm "Tạo lại" trên tab tương ứng nếu muốn cập nhật 100% đồng bộ.`
        : ``,
      ``,
      `---`,
      ``,
    ].filter((l, idx, arr) => !(l === "" && arr[idx - 1] === ""));

    let sectionNo = 1;
    let hasRichAiArtifacts = false;

    // 1. Personal Study Notes
    if (notes?.content?.trim()) {
      lines.push(`## ${sectionNo++}. Ghi chú cá nhân của bạn`, ``, notes.content.trim(), ``, `---`, ``);
    }

    // 2. Weak-Spot Diagnosis (from Quiz attempts)
    if (quizHistory && quizHistory.weakUnits.length > 0) {
      lines.push(
        `## ${sectionNo++}. Chẩn đoán phần kiến thức cần ôn kỹ (Vùng yếu)`,
        ``,
        `Dựa trên lịch sử luyện đề của bạn, hãy ưu tiên đọc kỹ lại các phần sau:`,
        ``,
      );
      for (const w of quizHistory.weakUnits) {
        lines.push(`- **${w.label}** _(sai ${w.missCount} lần)_: "${w.snippet}"`);
      }
      lines.push(``, `---`, ``);
    }

    // 3. Cached Summary (deterministic priority: detailed > section > brief; uses heading + body cleanly)
    const sum =
      (artifacts["summary:detailed"] as SummaryArtifact | undefined) ??
      (artifacts["summary:section"] as SummaryArtifact | undefined) ??
      (artifacts["summary:brief"] as SummaryArtifact | undefined);
    if (sum && (sum.overview || sum.bullets?.length)) {
      hasRichAiArtifacts = true;
      lines.push(`## ${sectionNo++}. Tóm tắt trọng tâm`, ``);
      if (sum.overview) lines.push(sum.overview, ``);
      for (const b of sum.bullets ?? []) {
        const cite = b.source ? ` [${shortCiteLabel(b.source.label, b.source.unitStart)}]` : "";
        const heading = b.heading?.trim();
        const body = b.body?.trim() ?? "";
        if (heading && body) {
          lines.push(`- **${heading}**: ${body}${cite}`);
        } else if (body || heading) {
          lines.push(`- ${body || heading}${cite}`);
        }
      }
      lines.push(``, `---`, ``);
    }

    // 4. Cached Mastery Concepts & Key Terms
    const concepts = artifacts["concepts"] as
      | {
          summaryLine?: string;
          concepts?: {
            title: string;
            takeaway: string;
            detailBullets?: string[];
            coveredQuestions?: string[];
            source?: { label: string; unitStart: number };
          }[];
          keyTerms?: { term: string; translation?: string; definition: string }[];
        }
      | undefined;
    if (concepts?.concepts?.length) {
      hasRichAiArtifacts = true;
      lines.push(`## ${sectionNo++}. Kiến thức trọng tâm cần nắm`, ``);
      if (concepts.summaryLine) lines.push(`_${concepts.summaryLine}_`, ``);
      for (const c of concepts.concepts) {
        const cite = c.source ? ` [${shortCiteLabel(c.source.label, c.source.unitStart)}]` : "";
        lines.push(`### ${c.title}${cite}`, c.takeaway);
        for (const b of c.detailBullets ?? []) {
          lines.push(`- ${b}`);
        }
        if (c.coveredQuestions?.length) {
          lines.push(`- _Áp dụng giải:_ ${c.coveredQuestions.join(", ")}`);
        }
        lines.push(``);
      }
      if (concepts.keyTerms?.length) {
        lines.push(`### Thuật ngữ chuyên ngành`, ``);
        for (const t of concepts.keyTerms) {
          lines.push(`- **${t.term}**${t.translation ? ` (${t.translation})` : ""}: ${t.definition}`);
        }
        lines.push(``);
      }
      lines.push(`---`, ``);
    }

    // 5. Solved Uploaded Exam (MCQs + True/False + Essay Rubrics)
    const solvedExam = artifacts[EXAM_SOLVED_KEY] as SolvedExamArtifact | undefined;
    if (solvedExam && (solvedExam.mcqs.length > 0 || solvedExam.essays.length > 0)) {
      hasRichAiArtifacts = true;
      lines.push(
        `## ${sectionNo++}. Đáp án & Lời giải Đề gốc (${solvedExam.mcqs.length} câu trắc nghiệm${solvedExam.essays.length > 0 ? ` · ${solvedExam.essays.length} câu tự luận` : ""})`,
        ``,
      );
      for (const q of solvedExam.mcqs) {
        const prov = PROVENANCE_LABEL[q.provenance] ?? q.provenance;
        lines.push(`### ${q.displayLabel}: ${q.question} _(${prov})_`);
        q.options.forEach((opt, idx) => {
          const isCorrect = q.correctIndices.includes(idx);
          lines.push(`- ${isCorrect ? "✅" : "⬜"} **${String.fromCharCode(65 + idx)}.** ${opt}`);
        });
        if (q.domainBasis) {
          lines.push(`> **Căn cứ:** ${q.domainBasis}`);
        }
        lines.push(
          `> **Giải thích** [${shortCiteLabel(q.source.label, q.source.unitStart)}]: ${q.explanation}`,
          ``,
        );
      }
      if (solvedExam.essays.length > 0) {
        lines.push(`### Phần Tự luận & Biểu điểm gợi ý`, ``);
        for (const e of solvedExam.essays) {
          lines.push(`#### ${e.displayLabel}${e.points ? ` (${e.points})` : ""}: ${e.prompt}`);
          lines.push(`**Các ý chấm điểm chính:**`);
          for (const pt of e.rubricPoints) {
            lines.push(`- ${pt}`);
          }
          lines.push(``, `**Bài giải mẫu:** ${e.sampleAnswer}`, ``);
        }
      }
      lines.push(`---`, ``);
    }

    // 6. Cached AI Quiz Questions (if any)
    const quizKeys = Object.keys(artifacts)
      .filter((k) => k.startsWith("quiz:") && !k.startsWith("quiz:weak:"))
      .sort();
    if (quizKeys.length > 0) {
      const quiz = artifacts[quizKeys[quizKeys.length - 1]!] as QuizArtifact | undefined;
      if (quiz?.questions?.length) {
        hasRichAiArtifacts = true;
        lines.push(`## ${sectionNo++}. Câu hỏi trắc nghiệm mở rộng`, ``);
        for (const q of quiz.questions) {
          lines.push(`### Câu ${q.id}: ${q.question}`);
          q.options.forEach((opt, idx) => {
            const prefix = idx === q.correctIndex ? "✅" : "⬜";
            lines.push(`- ${prefix} **${String.fromCharCode(65 + idx)}.** ${opt}`);
          });
          lines.push(
            `> **Giải thích** [${shortCiteLabel(q.source.label, q.source.unitStart)}]: ${q.explanation}`,
            ``,
          );
        }
        lines.push(`---`, ``);
      }
    }

    // 7. Cached Active-Recall Flashcards (if any)
    const flashcards = artifacts["flashcards"] as FlashcardArtifact | undefined;
    if (flashcards?.cards?.length) {
      hasRichAiArtifacts = true;
      lines.push(`## ${sectionNo++}. Bộ thẻ nhớ ôn tập nhanh (${flashcards.cards.length} thẻ)`, ``);
      for (const c of flashcards.cards) {
        const cite = c.source ? ` _[${shortCiteLabel(c.source.label, c.source.unitStart)}]_` : "";
        lines.push(`- **Hỏi:** ${c.front}${cite}`, `  - **Đáp:** ${c.back}`);
      }
      lines.push(``, `---`, ``);
    }

    // 8. Clean Table of Contents (or unit previews only when no AI artifacts exist yet)
    if (!hasRichAiArtifacts) {
      lines.push(`## ${sectionNo++}. Đề cương theo từng trang / mục`, ``);
      for (const u of units) {
        const preview = u.text.replace(/\s+/g, " ").trim().slice(0, 320);
        lines.push(`### ${u.label}`, ``, `${preview}${u.text.length > 320 ? "…" : ""}`, ``);
      }
    } else {
      lines.push(`## ${sectionNo++}. Mục lục nguồn tài liệu (${units.length} phần/trang)`, ``);
      for (const u of units.slice(0, 60)) {
        lines.push(`- **${u.label}**`);
      }
      if (units.length > 60) {
        lines.push(`- _... và ${units.length - 60} trang/mục tiếp theo_`);
      }
      lines.push(``);
    }

    const safeSlug = doc.title
      .toLowerCase()
      .replace(/[^a-z0-9\u00C0-\u1EF9]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);

    return {
      ok: true,
      markdown: lines.join("\n"),
      fileName: `De-cuong-${safeSlug || "docbrain"}.md`,
      docTitle: doc.title,
      hasStaleArtifacts,
    };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "study.export_guide_failed", { code });
    return { ok: false, error: "Không thể xuất đề cương ôn tập." };
  }
}
