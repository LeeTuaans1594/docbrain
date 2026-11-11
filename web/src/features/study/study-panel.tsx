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
import { useIsSplitView } from "./workspace-shell";

type StudyTab = Exclude<WorkspaceTab, "reader">;

const MOBILE_TABS: { id: StudyTab; label: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "chat", label: "Hỏi đáp", icon: MessageCircleQuestion },
  { id: "summary", label: "Tóm tắt", icon: FileText },
  { id: "quiz", label: "Quiz", icon: HelpCircle },
  { id: "flashcards", label: "Flashcard", icon: Layers },
  { id: "glossary", label: "Thuật ngữ", icon: BookOpen },
  { id: "mindmap", label: "Sơ đồ", icon: GitBranch },
];

/**
 * Clean Study Workspace for `/app/documents/[id]`:
 * - On Desktop (`md:` and up), navigation between the 6 tools lives exclusively in the Left Sidebar
 *   so the function panel is never crowded with duplicate tab bars.
 * - On Mobile (`< 768px` where the Left Sidebar is hidden), a compact horizontal switcher appears.
 */
export function StudyPanel() {
  const { tab: rawTab, isSplit } = useIsSplitView();
  const tab: StudyTab = rawTab === "reader" ? "chat" : rawTab;

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card shadow-2xs transition-all",
        isSplit
          ? "h-[calc(100vh-8.5rem)] min-h-[560px] lg:sticky lg:top-18"
          : "min-h-[calc(100vh-9rem)]",
      )}
      data-testid="study-panel"
      data-layout-mode={isSplit ? "split" : "full"}
    >
      {/* Only visible on mobile screens (<768px) where the Left Sidebar is hidden */}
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
