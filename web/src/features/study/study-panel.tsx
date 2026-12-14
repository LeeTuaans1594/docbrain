"use client";

import { useState } from "react";
import { FileText, GitBranch, HelpCircle, Layers, Lightbulb, MessageCircleQuestion } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConceptsPanel } from "@/features/concepts/components/concepts-panel";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { SummaryPanel } from "@/features/summary/components/summary-panel";
import { QuizPanel } from "@/features/quiz/components/quiz-panel";
import { FlashcardPanel } from "@/features/flashcards/components/flashcard-panel";
import { MindmapPanel } from "@/features/mindmap/components/mindmap-panel";
import type { ConceptsArtifact } from "@/features/concepts/schema";
import type { SummaryArtifact } from "@/features/summary/schema";
import type { FlashcardArtifact } from "@/features/flashcards/schema";
import type { MindmapArtifact } from "@/features/mindmap/schema";
import type { ExtractedExamBank } from "@/features/documents/types";
import type { SolvedExamArtifact } from "@/features/quiz/schema";
import { setWorkspaceTab, type WorkspaceTab } from "./workspace-state";
import { useIsSplitView, ZoomStudyButton } from "./workspace-shell";

const MOBILE_TABS: { id: WorkspaceTab; label: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "concepts", label: "Trọng tâm", icon: Lightbulb },
  { id: "quiz", label: "Giải đề / Quiz", icon: HelpCircle },
  { id: "chat", label: "Hỏi đáp", icon: MessageCircleQuestion },
  { id: "summary", label: "Tóm tắt", icon: FileText },
  { id: "flashcards", label: "Thẻ nhớ", icon: Layers },
  { id: "mindmap", label: "Sơ đồ", icon: GitBranch },
];

const TAB_TITLES: Record<WorkspaceTab, { title: string; icon: typeof MessageCircleQuestion }> = {
  concepts: { title: "Kiến thức trọng tâm", icon: Lightbulb },
  chat: { title: "Hỏi đáp & Đối chiếu", icon: MessageCircleQuestion },
  summary: { title: "Tóm tắt 3 cấp độ", icon: FileText },
  quiz: { title: "Giải đề & Trắc nghiệm", icon: HelpCircle },
  flashcards: { title: "Thẻ nhớ SM-2 (Flashcard)", icon: Layers },
  mindmap: { title: "Sơ đồ tư duy", icon: GitBranch },
};

/**
 * Clean Study Workspace for `/app/documents/[id]`:
 * - Desktop tool navigation lives in the Left Sidebar (6 high-value tools; standalone Glossary pruned).
 * - Top bar inside StudyPanel shows the active tool title + an intuitive Zoom/Expand toggle.
 */
export function StudyPanel({
  initialArtifacts = {},
}: {
  initialArtifacts?: Record<string, unknown>;
}) {
  const { tab, isSplit, showStudy } = useIsSplitView();
  const safeTab: WorkspaceTab = tab in TAB_TITLES ? tab : "chat";
  const [visited, setVisited] = useState<Record<WorkspaceTab, boolean>>(() => ({
    concepts: safeTab === "concepts",
    chat: true,
    summary: safeTab === "summary",
    quiz: safeTab === "quiz",
    flashcards: safeTab === "flashcards",
    mindmap: safeTab === "mindmap",
  }));

  if (!visited[safeTab]) {
    setVisited((prev) => ({ ...prev, [safeTab]: true }));
  }

  if (!showStudy) return null;

  const meta = TAB_TITLES[safeTab];
  const Icon = meta.icon;

  const initialConcepts = initialArtifacts["concepts"] as ConceptsArtifact | undefined;
  const initialSummaryBrief = initialArtifacts["summary:brief"] as SummaryArtifact | undefined;
  const initialFlashcards = initialArtifacts["flashcards"] as FlashcardArtifact | undefined;
  const initialMindmap = initialArtifacts["mindmap"] as MindmapArtifact | undefined;
  const initialExamBank = initialArtifacts["exam_bank"] as ExtractedExamBank | undefined;
  const initialSolvedExam = initialArtifacts["exam_solved:v1"] as SolvedExamArtifact | undefined;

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
      {/* Mobile-only switcher (<768px where Left Sidebar is hidden): sleek single-row scrollable pill bar */}
      <div
        role="tablist"
        aria-label="Công cụ học tập (di động)"
        className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/75 bg-muted/45 px-2 py-1.5 md:hidden"
      >
        {MOBILE_TABS.map((t) => {
          const active = safeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setWorkspaceTab(t.id)}
              className={cn(
                "inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "bg-card text-primary shadow-2xs ring-1 ring-border/80"
                  : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
              )}
            >
              <t.icon className="size-3.5 shrink-0" aria-hidden />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Clean Pane Toolbar with Zoom/Split toggle */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/75 bg-muted/35 px-4 py-2">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
          <Icon className="size-3.5 text-primary" aria-hidden />
          <span>{meta.title}</span>
        </span>
        <ZoomStudyButton />
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col", isSplit ? "p-4" : "p-5 sm:p-6")}>
        {visited.concepts && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "concepts" && "hidden")}>
            <ConceptsPanel initialArtifact={initialConcepts} />
          </div>
        )}
        {visited.chat && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "chat" && "hidden")}>
            <ChatPanel />
          </div>
        )}
        {visited.summary && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "summary" && "hidden")}>
            <SummaryPanel initialBrief={initialSummaryBrief} />
          </div>
        )}
        {visited.quiz && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "quiz" && "hidden")}>
            <QuizPanel initialExamBank={initialExamBank} initialSolvedExam={initialSolvedExam} />
          </div>
        )}
        {visited.flashcards && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "flashcards" && "hidden")}>
            <FlashcardPanel initialArtifact={initialFlashcards} />
          </div>
        )}
        {visited.mindmap && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "mindmap" && "hidden")}>
            <MindmapPanel initialArtifact={initialMindmap} />
          </div>
        )}
      </div>
    </div>
  );
}
