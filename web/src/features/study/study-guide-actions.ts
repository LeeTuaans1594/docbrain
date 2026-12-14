"use server";

import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { resolveCategoryMeta, type DocumentClassification } from "@/features/classification/classifier";
import { QUIZ_HISTORY_KEY, type QuizArtifact, type QuizHistoryArtifact } from "@/features/quiz/schema";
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
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const existing = await deps.repo.getArtifact<StudyNotesArtifact>(userId, documentId, STUDY_NOTES_KEY);
    const prev = existing?.content?.trim() ?? "";
    const next = prev ? `${prev}\n\n---\n${entry.trim()}` : entry.trim();
    await deps.repo.saveArtifact(userId, documentId, STUDY_NOTES_KEY, {
      content: next,
      updatedAt: new Date().toISOString(),
    } satisfies StudyNotesArtifact);
    return { ok: true, content: next };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "study.append_note_failed", { code });
    return { ok: false, error: "Không thể ghim vào ghi chú." };
  }
}

export async function compileStudyGuideAction(
  documentId: string,
): Promise<{ ok: true; markdown: string; fileName: string } | { ok: false; error: string }> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const doc = await deps.repo.get(userId, documentId);
    if (!doc) return { ok: false, error: "Không tìm thấy tài liệu." };
    const units = await deps.repo.getUnits(userId, documentId);
    const artifacts = (doc.progress.artifacts ?? {}) as Record<string, unknown>;

    const classification = artifacts["classification"] as DocumentClassification | undefined;
    const catMeta = resolveCategoryMeta(classification);
    const notes = artifacts[STUDY_NOTES_KEY] as StudyNotesArtifact | undefined;
    const quizHistory = artifacts[QUIZ_HISTORY_KEY] as QuizHistoryArtifact | undefined;

    const lines: string[] = [
      `# ĐỀ CƯƠNG ÔN TẬP: ${doc.title}`,
      ``,
      `- **Chủ đề / Lĩnh vực**: ${catMeta.icon} ${catMeta.label}`,
      `- **Quy mô tài liệu**: ${units.length} ${doc.kind === "pdf" ? "trang" : "mục / slide"}`,
      `- **Ngày trích xuất**: ${new Date().toLocaleDateString("vi-VN")}`,
    ];

    if (quizHistory && quizHistory.attempts.length > 0) {
      lines.push(
        `- **Mức độ nắm vững (Quiz Mastery)**: ${quizHistory.masteryPercentage}% (qua ${quizHistory.attempts.length} lần làm bài)`,
      );
    }
    lines.push(``, `---`, ``);

    // 1. Personal Study Notes
    if (notes?.content) {
      lines.push(`## 1. Ghi chú cá nhân`, ``, notes.content, ``, `---`, ``);
    }

    // 2. Weak-Spot Diagnosis
    if (quizHistory && quizHistory.weakUnits.length > 0) {
      lines.push(`## 2. Chẩn đoán mục kiến thức cần củng cố (Weak-Spot Diagnosis)`, ``);
      for (const w of quizHistory.weakUnits) {
        lines.push(`- **${w.label}** — Làm sai ${w.missCount} lần: _"${w.snippet}"_`);
      }
      lines.push(``, `---`, ``);
    }

    // 3. Cached AI Summary (if any)
    const summaryKeys = Object.keys(artifacts).filter((k) => k.startsWith("summary:"));
    if (summaryKeys.length > 0) {
      const sum = artifacts[summaryKeys[0]] as {
        overview?: string;
        bullets?: { text: string; source?: { label: string; unitStart: number } }[];
      };
      if (sum?.overview || sum?.bullets?.length) {
        lines.push(`## 3. Tóm tắt trọng tâm (AI Grounded Summary)`, ``);
        if (sum.overview) lines.push(sum.overview, ``);
        for (const b of sum.bullets ?? []) {
          const cite = b.source ? ` [${shortCiteLabel(b.source.label, b.source.unitStart)}]` : "";
          lines.push(`- ${b.text}${cite}`);
        }
        lines.push(``, `---`, ``);
      }
    }

    // 4. Cached Mastery Concepts & Key Terms (if any)
    const concepts = artifacts["concepts"] as
      | {
          summaryLine?: string;
          concepts?: { title: string; takeaway: string; detailBullets?: string[]; source?: { label: string; unitStart: number } }[];
          keyTerms?: { term: string; translation?: string; definition: string }[];
        }
      | undefined;
    if (concepts?.concepts?.length) {
      lines.push(`## 4. Kiến thức trọng tâm`, ``);
      if (concepts.summaryLine) lines.push(`_${concepts.summaryLine}_`, ``);
      for (const c of concepts.concepts) {
        const cite = c.source ? ` [${shortCiteLabel(c.source.label, c.source.unitStart)}]` : "";
        lines.push(`### ${c.title}${cite}`, c.takeaway);
        for (const b of c.detailBullets ?? []) {
          lines.push(`- ${b}`);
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

    // 5. Cached Quiz Questions (if any)
    const quizKeys = Object.keys(artifacts).filter((k) => k.startsWith("quiz:"));
    if (quizKeys.length > 0) {
      const quiz = artifacts[quizKeys[0]] as QuizArtifact | undefined;
      if (quiz?.questions?.length) {
        lines.push(`## 5. Câu hỏi trắc nghiệm ôn tập`, ``);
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

    // 6. Document Structural Outline
    lines.push(`## 6. Đề cương chi tiết theo từng trang / mục`, ``);
    for (const u of units) {
      const preview = u.text.replace(/\s+/g, " ").trim().slice(0, 260);
      lines.push(`### ${u.label}`, ``, `${preview}${u.text.length > 260 ? "…" : ""}`, ``);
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
    };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "study.export_guide_failed", { code });
    return { ok: false, error: "Không thể xuất đề cương ôn tập." };
  }
}
