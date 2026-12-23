"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, FileEdit, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { compileStudyGuideAction, getStudyNoteAction, saveStudyNoteAction } from "./study-guide-actions";
import { notifyStudyNoteUpdated, useWorkspaceState } from "./workspace-state";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function markdownToPrintableHtml(markdown: string, title: string): string {
  const htmlLines = markdown.split("\n").map((line) => {
    const t = line.trim();
    if (!t) return "";
    if (t === "---") return "<hr/>";
    if (t.startsWith("#### ")) return `<h4>${escapeHtml(t.slice(5))}</h4>`;
    if (t.startsWith("### ")) return `<h3>${escapeHtml(t.slice(4))}</h3>`;
    if (t.startsWith("## ")) return `<h2>${escapeHtml(t.slice(3))}</h2>`;
    if (t.startsWith("# ")) return `<h1>${escapeHtml(t.slice(2))}</h1>`;
    if (t.startsWith("> ")) {
      const inner = escapeHtml(t.slice(2)).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      return `<blockquote>${inner}</blockquote>`;
    }
    if (t.startsWith("- ")) {
      const inner = escapeHtml(t.slice(2))
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/_(.+?)_/g, "<em>$1</em>");
      return `<li>${inner}</li>`;
    }
    const para = escapeHtml(t)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/_(.+?)_/g, "<em>$1</em>");
    return `<p>${para}</p>`;
  });

  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
  <style>
    body { font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif; color: #1c1917; max-width: 820px; margin: 28px auto; padding: 0 24px; line-height: 1.65; font-size: 13.5px; }
    h1 { font-size: 21px; border-bottom: 2px solid #3d369e; padding-bottom: 8px; margin-bottom: 12px; }
    h2 { font-size: 16.5px; color: #2e2882; margin-top: 22px; margin-bottom: 8px; }
    h3 { font-size: 14.5px; margin-top: 14px; margin-bottom: 6px; }
    h4 { font-size: 13.5px; margin-top: 10px; margin-bottom: 4px; }
    blockquote { margin: 6px 0 10px; padding: 6px 12px; border-left: 3px solid #3d369e; background: #f8f5ef; border-radius: 4px; }
    li { margin: 3px 0 3px 18px; }
    hr { border: none; border-top: 1px solid #e5dfd3; margin: 16px 0; }
    @media print { body { margin: 0; padding: 12px; } }
  </style></head><body>${htmlLines.join("\n")}</body></html>`;
}

function noteDraftKey(documentId: string): string {
  return `docbrain:note-draft:${documentId}`;
}

export function StudyGuideToolbar({
  documentId,
  initialNote,
}: {
  documentId: string;
  initialNote?: string;
}) {
  const { studyNote, activeDocumentId } = useWorkspaceState();
  const [notesOpen, setNotesOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [exporting, setExporting] = useState<"md" | "copy" | "pdf" | null>(null);

  const syncedNote =
    activeDocumentId === documentId && studyNote !== null ? studyNote : (initialNote ?? "");
  const noteText = draftNote ?? syncedNote;

  useEffect(() => {
    if (initialNote !== undefined) return;
    void getStudyNoteAction(documentId).then((n) => {
      notifyStudyNoteUpdated(n);
    });
  }, [documentId, initialNote]);

  async function handleToggleNotes() {
    const nextOpen = !notesOpen;
    setExportOpen(false);
    setNotesOpen(nextOpen);
    if (nextOpen) {
      let unsaved: string | null = null;
      try {
        unsaved = window.sessionStorage.getItem(noteDraftKey(documentId));
      } catch {
        // Ignore storage access errors
      }
      setDraftNote(unsaved);
      const fresh = await getStudyNoteAction(documentId);
      notifyStudyNoteUpdated(fresh);
    }
  }

  async function handleSaveNote() {
    setSavingNote(true);
    const trimmed = noteText.trim();
    const res = await saveStudyNoteAction(documentId, trimmed);
    setSavingNote(false);
    if (res.ok) {
      notifyStudyNoteUpdated(trimmed);
      setDraftNote(null);
      try {
        window.sessionStorage.removeItem(noteDraftKey(documentId));
      } catch {
        // Ignore storage errors
      }
      toast.success("Đã lưu ghi chú học tập.");
      setNotesOpen(false);
    } else {
      toast.error(res.error);
    }
  }

  async function handleDownloadMd() {
    setExporting("md");
    const res = await compileStudyGuideAction(documentId);
    setExporting(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const blob = new Blob([res.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setExportOpen(false);
    if (res.hasStaleArtifacts) {
      toast.warning("Đã tải xuống Đề cương — lưu ý: Tóm tắt/Thẻ nhớ cũ hơn đáp án bạn vừa chỉnh sửa.");
    } else {
      toast.success("Đã tải xuống Đề cương Ôn tập (.md)!");
    }
  }

  async function handleCopyMd() {
    setExporting("copy");
    const res = await compileStudyGuideAction(documentId);
    setExporting(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    await navigator.clipboard.writeText(res.markdown);
    setExportOpen(false);
    if (res.hasStaleArtifacts) {
      toast.warning("Đã sao chép — lưu ý: Tóm tắt/Thẻ nhớ cũ hơn đáp án bạn vừa chỉnh sửa.");
    } else {
      toast.success("Đã sao chép toàn bộ Đề cương Ôn tập vào bộ nhớ tạm!");
    }
  }

  async function handlePrintPdf() {
    setExporting("pdf");
    const res = await compileStudyGuideAction(documentId);
    setExporting(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const win = window.open("", "_blank", "noopener,noreferrer,width=900,height=780");
    if (!win) {
      toast.error("Trình duyệt đang chặn cửa sổ bật lên. Bạn hãy tải file .md hoặc cho phép Pop-up.");
      return;
    }
    win.document.open();
    win.document.write(markdownToPrintableHtml(res.markdown, `Đề cương — ${res.docTitle}`));
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
    setExportOpen(false);
    if (res.hasStaleArtifacts) {
      toast.warning("Bản in có cảnh báo đồng bộ vì Tóm tắt/Thẻ nhớ cũ hơn đáp án bạn vừa chỉnh sửa.");
    }
  }

  const hasNote = noteText.trim().length > 0;

  return (
    <div className="relative flex flex-wrap items-center gap-1 sm:gap-1.5">
      <button
        type="button"
        data-testid="study-notes-toggle"
        onClick={() => void handleToggleNotes()}
        className="inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-lg border bg-background px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:gap-1.5 sm:px-2.5"
        title="Mở sổ ghi chú học tập cho tài liệu này"
      >
        <FileEdit className="size-3.5 text-primary" aria-hidden />
        <span>Ghi chú</span>
        {hasNote && <span className="size-1.5 rounded-full bg-emerald-500" aria-label="Đã có ghi chú" />}
      </button>

      <button
        type="button"
        data-testid="export-study-guide"
        disabled={exporting !== null}
        onClick={() => void handleDownloadMd()}
        className="inline-flex min-h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-primary/30 bg-primary/10 px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 disabled:opacity-50 sm:gap-1.5 sm:px-2.5"
        title="Tải xuống Đề cương Ôn tập tổng hợp (.md)"
      >
        {exporting === "md" ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <Download className="size-3.5" aria-hidden />
        )}
        <span>Đề cương</span>
      </button>

      <button
        type="button"
        data-testid="export-study-guide-more"
        aria-label="Tùy chọn sao chép hoặc in PDF đề cương"
        title="Sao chép Markdown hoặc In / Lưu PDF"
        onClick={() => {
          setNotesOpen(false);
          setExportOpen((v) => !v);
        }}
        className="inline-flex min-h-8 items-center justify-center rounded-lg border bg-background px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Printer className="size-3.5" aria-hidden />
      </button>

      {exportOpen && (
        <div
          className="absolute right-0 top-10 z-40 w-56 space-y-1 rounded-xl border bg-card p-2 shadow-lg"
          data-testid="study-export-popover"
        >
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleDownloadMd()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Download className="size-3.5 text-primary" aria-hidden />
            <span>Tải file Markdown (.md)</span>
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleCopyMd()}
            data-testid="copy-study-guide-md"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Copy className="size-3.5 text-primary" aria-hidden />
            <span>Sao chép toàn bộ đề cương</span>
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handlePrintPdf()}
            data-testid="print-study-guide-pdf"
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Printer className="size-3.5 text-primary" aria-hidden />
            <span>In / Lưu thành PDF</span>
          </button>
        </div>
      )}

      {notesOpen && (
        <div
          className="absolute right-0 top-10 z-40 w-80 space-y-2.5 rounded-xl border bg-card p-3.5 shadow-lg sm:w-96"
          data-testid="study-notes-popover"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">📝 Ghi chú học tập cá nhân</span>
            <button
              type="button"
              onClick={() => setNotesOpen(false)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Đóng
            </button>
          </div>
          <textarea
            data-testid="study-notes-input"
            value={noteText}
            onChange={(e) => {
              const val = e.target.value;
              setDraftNote(val);
              try {
                window.sessionStorage.setItem(noteDraftKey(documentId), val);
              } catch {
                // Ignore storage quota errors
              }
            }}
            rows={5}
            placeholder="Ghi lại ý chính, công thức cần nhớ hoặc các câu đã ghim từ Khung đọc & Hỏi đáp (sẽ được đính kèm khi Xuất Đề cương)..."
            className="w-full rounded-lg border bg-background p-2.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              size="xs"
              data-testid="study-notes-save"
              disabled={savingNote}
              onClick={() => void handleSaveNote()}
            >
              {savingNote ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
              Lưu ghi chú
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
