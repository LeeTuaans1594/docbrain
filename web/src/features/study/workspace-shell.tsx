"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpenText, Columns2, Maximize2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  setWorkspaceManualSplit,
  setWorkspaceTab,
  useWorkspaceState,
} from "./workspace-state";

export function useIsSplitView(): {
  tab: ReturnType<typeof useWorkspaceState>["tab"];
  isSplit: boolean;
  isReaderOnly: boolean;
  isToolFullWidth: boolean;
} {
  const { tab, manualSplit } = useWorkspaceState();
  const sp = useSearchParams();
  const hasQuote = Boolean(sp.get("q"));

  if (tab === "reader") {
    return { tab, isSplit: false, isReaderOnly: true, isToolFullWidth: false };
  }
  if (tab === "chat") {
    const isSplit = manualSplit ?? true;
    return { tab, isSplit, isReaderOnly: false, isToolFullWidth: !isSplit };
  }
  // For summary, quiz, flashcards, glossary, mindmap:
  // Default to spacious full-width unless a quote citation (?q=...) is active or user toggled split on.
  const isSplit = manualSplit ?? hasQuote;
  return { tab, isSplit, isReaderOnly: false, isToolFullWidth: !isSplit };
}

/** Header action button to toggle between side-by-side split view and spacious full-width mode. */
export function WorkspaceModeToggle() {
  const { tab, isSplit, isReaderOnly } = useIsSplitView();

  if (isReaderOnly) {
    return (
      <button
        type="button"
        data-testid="toggle-split-reader"
        onClick={() => setWorkspaceTab("chat")}
        className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
      >
        <Sparkles className="size-3.5" aria-hidden />
        <span>Mở Hỏi đáp & Công cụ AI</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid="toggle-split-reader"
      onClick={() => setWorkspaceManualSplit(!isSplit)}
      title={
        isSplit
          ? "Ẩn trang văn bản gốc để mở rộng công cụ học tập toàn màn hình"
          : "Mở trang văn bản gốc bên cạnh để đối chiếu trích dẫn"
      }
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
        isSplit
          ? "border-border bg-muted/60 text-foreground hover:bg-muted"
          : "border-primary/25 bg-primary/10 text-primary hover:bg-primary/20",
      )}
    >
      {isSplit ? (
        <>
          <Maximize2 className="size-3.5 shrink-0" aria-hidden />
          <span className="hidden sm:inline">
            {tab === "chat" ? "Mở rộng khung Hỏi đáp" : "Đóng văn bản gốc (Toàn màn hình)"}
          </span>
        </>
      ) : (
        <>
          <Columns2 className="size-3.5 shrink-0" aria-hidden />
          <span className="hidden sm:inline">Mở trang gốc đối chiếu</span>
        </>
      )}
    </button>
  );
}

/** Wraps the Monograph Reading Sheet inside DocumentViewer so it hides when a tool is in full-width mode. */
export function ViewerReadingContainer({ children }: { children: ReactNode }) {
  const { isSplit, isReaderOnly } = useIsSplitView();
  if (!isSplit && !isReaderOnly) {
    return null;
  }
  return (
    <div
      className={cn(
        "transition-all duration-200",
        isReaderOnly ? "mx-auto w-full max-w-5xl" : "w-full",
      )}
    >
      {children}
    </div>
  );
}

/** Grid container for the lower workspace area (Reading Sheet + StudyPanel). */
export function WorkspaceBodyGrid({
  viewerBody,
  studyPanel,
}: {
  viewerBody: ReactNode;
  studyPanel: ReactNode;
}) {
  const { isSplit, isReaderOnly } = useIsSplitView();

  if (isReaderOnly) {
    return <div className="w-full">{viewerBody}</div>;
  }

  if (!isSplit) {
    return <div className="w-full">{studyPanel}</div>;
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(480px,0.96fr)] xl:grid-cols-[minmax(0,1.02fr)_minmax(540px,0.98fr)]">
      {viewerBody}
      {studyPanel}
    </div>
  );
}

export function ReaderModeBanner() {
  const { isReaderOnly } = useIsSplitView();
  if (!isReaderOnly) return null;
  return (
    <div className="mb-3 flex items-center justify-between rounded-lg border border-primary/20 bg-primary/5 px-3.5 py-2 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
        <BookOpenText className="size-3.5 text-primary" aria-hidden />
        Chế độ đọc toàn màn hình — chọn công cụ bất kỳ ở thanh bên trái để phân tích tài liệu.
      </span>
      <button
        type="button"
        onClick={() => setWorkspaceTab("chat")}
        className="font-semibold text-primary hover:underline"
      >
        Chuyển sang Hỏi đáp song song →
      </button>
    </div>
  );
}

