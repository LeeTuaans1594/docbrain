"use client";

import { BookOpen, FileText, GitBranch, HelpCircle, Layers, MessageCircleQuestion } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { SummaryPanel } from "@/features/summary/components/summary-panel";
import { QuizPanel } from "@/features/quiz/components/quiz-panel";
import { FlashcardPanel } from "@/features/flashcards/components/flashcard-panel";
import { GlossaryPanel } from "@/features/glossary/components/glossary-panel";
import { MindmapPanel } from "@/features/mindmap/components/mindmap-panel";
import { setWorkspaceTab, type WorkspaceTab } from "./workspace-state";
import { useIsSplitView, ZoomStudyButton } from "./workspace-shell";

const MOBILE_TABS: { id: WorkspaceTab; label: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "chat", label: "Hỏi đáp", icon: MessageCircleQuestion },
  { id: "summary", label: "Tóm tắt", icon: FileText },
  { id: "quiz", label: "Quiz", icon: HelpCircle },
  { id: "flashcards", label: "Flashcard", icon: Layers },
  { id: "glossary", label: "Thuật ngữ", icon: BookOpen },
  { id: "mindmap", label: "Sơ đồ", icon: GitBranch },
];

const TAB_TITLES: Record<WorkspaceTab, { title: string; icon: typeof MessageCircleQuestion }> = {
  chat: { title: "Hỏi đáp & Đối chiếu", icon: MessageCircleQuestion },
  summary: { title: "Tóm tắt 3 cấp độ", icon: FileText },
  quiz: { title: "Trắc nghiệm (Quiz)", icon: HelpCircle },
  flashcards: { title: "Thẻ ghi nhớ (Flashcard)", icon: Layers },
  glossary: { title: "Từ điển thuật ngữ", icon: BookOpen },
  mindmap: { title: "Sơ đồ tư duy", icon: GitBranch },
};

/**
 * Clean Study Workspace for `/app/documents/[id]`:
 * - Desktop tool navigation lives in the Left Sidebar.
 * - Top bar inside StudyPanel shows the active tool title + an intuitive Zoom/Expand toggle.
 */
export function StudyPanel() {
  const { tab, isSplit, showStudy } = useIsSplitView();
  if (!showStudy) return null;

  const meta = TAB_TITLES[tab];
  const Icon = meta.icon;

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card shadow-2xs transition-all",
        isSplit
          ? "h-[calc(100vh-8.5rem)] min-h-[560px] lg:sticky lg:top-18"
          : "min-h-[calc(100vh-8.5rem)]",
      )}
      data-testid="study-panel"
      data-layout-mode={isSplit ? "split" : "full"}
    >
      {/* Mobile-only switcher (<768px where Left Sidebar is hidden) */}
      <div
        role="tablist"
        aria-label="Công cụ học tập (di động)"
        className="grid shrink-0 grid-cols-3 gap-1 border-b bg-muted/35 p-1.5 sm:grid-cols-6 md:hidden"
      >
        {MOBILE_TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setWorkspaceTab(t.id)}
              className={cn(
                "flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-background text-primary shadow-2xs ring-1 ring-border/70"
                  : "text-muted-foreground hover:bg-background/50 hover:text-foreground",
              )}
            >
              <t.icon className="size-3.5 shrink-0" aria-hidden />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Clean Pane Toolbar with Zoom/Split toggle */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted/25 px-4 py-2">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
          <Icon className="size-3.5 text-primary" aria-hidden />
          <span>{meta.title}</span>
        </span>
        <ZoomStudyButton />
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col", isSplit ? "p-4" : "p-5 sm:p-6")}>
        {tab === "chat" && <ChatPanel />}
        {tab === "summary" && <SummaryPanel />}
        {tab === "quiz" && <QuizPanel />}
        {tab === "flashcards" && <FlashcardPanel />}
        {tab === "glossary" && <GlossaryPanel />}
        {tab === "mindmap" && <MindmapPanel />}
      </div>
    </div>
  );
}
