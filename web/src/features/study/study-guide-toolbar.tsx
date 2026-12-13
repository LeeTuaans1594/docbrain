"use client";

import { useEffect, useState } from "react";
import { Check, Download, FileEdit, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { compileStudyGuideAction, getStudyNoteAction, saveStudyNoteAction } from "./study-guide-actions";

export function StudyGuideToolbar({
  documentId,
  initialNote,
}: {
  documentId: string;
  initialNote?: string;
}) {
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteText, setNoteText] = useState(initialNote ?? "");
  const [savingNote, setSavingNote] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (initialNote !== undefined) return;
    void getStudyNoteAction(documentId).then((n) => setNoteText(n));
  }, [documentId, initialNote]);

  async function handleSaveNote() {
    setSavingNote(true);
    const res = await saveStudyNoteAction(documentId, noteText);
    setSavingNote(false);
    if (res.ok) {
      toast.success("Đã lưu ghi chú học tập.");
      setNotesOpen(false);
    } else {
      toast.error(res.error);
    }
  }

  async function handleExportGuide() {
    setExporting(true);
    const res = await compileStudyGuideAction(documentId);
    setExporting(false);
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
    toast.success("Đã tải xuống Đề cương Ôn tập (.md)!");
  }

  return (
    <div className="relative flex items-center gap-1.5">
      <button
        type="button"
        data-testid="study-notes-btn"
        onClick={() => setNotesOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        title="Ghi chú cá nhân cho tài liệu này"
      >
        <FileEdit className="size-3.5 text-primary" aria-hidden />
        <span className="hidden sm:inline">Ghi chú</span>
        {noteText.trim().length > 0 && (
          <span className="size-1.5 rounded-full bg-emerald-500" aria-label="Đã có ghi chú" />
        )}
      </button>

      <button
        type="button"
        data-testid="export-study-guide-btn"
        disabled={exporting}
        onClick={() => void handleExportGuide()}
        className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-50"
        title="Tổng hợp Tóm tắt + Thuật ngữ + Quiz + Ghi chú thành file Đề cương (.md)"
      >
        {exporting ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
        <span className="hidden sm:inline">Xuất Đề cương</span>
      </button>

      {notesOpen && (
        <div
          className="absolute right-0 top-9 z-40 w-80 space-y-2.5 rounded-xl border bg-card p-3.5 shadow-lg sm:w-96"
          data-testid="study-notes-popover"
        >
          <div className="flex items-center justify-between">
            <span className="font-serif text-xs font-semibold text-foreground">
              📝 Ghi chú học tập cá nhân
            </span>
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
            onChange={(e) => setNoteText(e.target.value)}
            rows={4}
            placeholder="Ghi lại ý chính, công thức cần nhớ hoặc câu hỏi cần trao đổi thêm (sẽ được đính kèm khi Xuất Đề cương)..."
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

