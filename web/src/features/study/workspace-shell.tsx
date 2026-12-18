"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Columns2, Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  setWorkspaceLayout,
  useWorkspaceState,
  type WorkspaceTab,
} from "./workspace-state";

export function useIsSplitView(): {
  tab: WorkspaceTab;
  isSplit: boolean;
  isReaderZoomed: boolean;
  isStudyZoomed: boolean;
  showReader: boolean;
  showStudy: boolean;
} {
  const { tab, layout } = useWorkspaceState();
  const sp = useSearchParams();
  const hasQuote = Boolean(sp.get("q"));

  if (layout === "reader-full") {
    return {
      tab,
      isSplit: false,
      isReaderZoomed: true,
      isStudyZoomed: false,
      showReader: true,
      showStudy: false,
    };
  }
  if (layout === "study-full") {
    return {
      tab,
      isSplit: false,
      isReaderZoomed: false,
      isStudyZoomed: true,
      showReader: false,
      showStudy: true,
    };
  }
  if (layout === "split" || tab === "chat" || hasQuote) {
    return {
      tab,
      isSplit: true,
      isReaderZoomed: false,
      isStudyZoomed: false,
      showReader: true,
      showStudy: true,
    };
  }

  // Default for Summary/Quiz/Flashcards/Glossary/Mindmap when no citation is active: spacious study view
  return {
    tab,
    isSplit: false,
    isReaderZoomed: false,
    isStudyZoomed: true,
    showReader: false,
    showStudy: true,
  };
}

/** Zoom/Expand button placed directly on the Document Reader pane toolbar. */
export function ZoomReaderButton() {
  const { isReaderZoomed } = useIsSplitView();

  return (
    <button
      type="button"
      data-testid="zoom-reader-btn"
      onClick={() => setWorkspaceLayout(isReaderZoomed ? "split" : "reader-full")}
      title={isReaderZoomed ? "Thu gọn về chế độ song song" : "Phóng to khung đọc tài liệu"}
      className={cn(
        "inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
        isReaderZoomed
          ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20"
          : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {isReaderZoomed ? (
        <>
          <Minimize2 className="size-3.5 shrink-0" aria-hidden />
          <span className="hidden sm:inline">Thu gọn</span>
        </>
      ) : (
        <>
          <Maximize2 className="size-3.5 shrink-0" aria-hidden />
          <span className="hidden sm:inline">Phóng to</span>
        </>
      )}
    </button>
  );
}

/** Zoom/Expand button placed directly on the Study Tool pane header. */
export function ZoomStudyButton() {
  const { isSplit } = useIsSplitView();

  return (
    <button
      type="button"
      data-testid="toggle-split-reader"
      onClick={() => setWorkspaceLayout(isSplit ? "study-full" : "split")}
      title={
        isSplit
          ? "Phóng to khung công cụ (ẩn tạm tài liệu gốc)"
          : "Mở tài liệu gốc song song để đối chiếu"
      }
      className={cn(
        "inline-flex min-h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
        isSplit
          ? "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
          : "border-primary/25 bg-primary/10 text-primary hover:bg-primary/20",
      )}
    >
      {isSplit ? (
        <>
          <Maximize2 className="size-3.5 shrink-0" aria-hidden />
          <span className="hidden sm:inline">Phóng to</span>
        </>
      ) : (
        <>
          <Columns2 className="size-3.5 shrink-0" aria-hidden />
          <span>Văn bản gốc</span>
        </>
      )}
    </button>
  );
}

/** Wraps the Monograph Reading Sheet inside DocumentViewer so it hides when study pane is zoomed. */
export function ViewerReadingContainer({ children }: { children: ReactNode }) {
  const { showReader, isReaderZoomed } = useIsSplitView();
  if (!showReader) return null;

  return (
    <div
      className={cn(
        "min-w-0 transition-all duration-200",
        isReaderZoomed ? "mx-auto w-full max-w-4xl" : "w-full",
      )}
    >
      {children}
    </div>
  );
}

/** Grid container for the workspace body (Continuous Reader + StudyPanel). */
export function WorkspaceBodyGrid({
  viewerBody,
  studyPanel,
}: {
  viewerBody: ReactNode;
  studyPanel: ReactNode;
}) {
  const { showReader, showStudy } = useIsSplitView();

  if (showReader && !showStudy) {
    return <div className="w-full">{viewerBody}</div>;
  }

  if (!showReader && showStudy) {
    return <div className="w-full">{studyPanel}</div>;
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.04fr)_minmax(480px,0.96fr)] xl:grid-cols-[minmax(0,1.06fr)_minmax(520px,0.94fr)]">
      {viewerBody}
      {studyPanel}
    </div>
  );
}
