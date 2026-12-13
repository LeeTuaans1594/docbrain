"use client";

import { BookOpen, FileText, GitBranch, HelpCircle, Layers, Lightbulb, MessageCircleQuestion } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConceptsPanel } from "@/features/concepts/components/concepts-panel";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { SummaryPanel } from "@/features/summary/components/summary-panel";
import { QuizPanel } from "@/features/quiz/components/quiz-panel";
import { FlashcardPanel } from "@/features/flashcards/components/flashcard-panel";
import { GlossaryPanel } from "@/features/glossary/components/glossary-panel";
import { MindmapPanel } from "@/features/mindmap/components/mindmap-panel";
import type { ConceptsArtifact } from "@/features/concepts/schema";
import type { SummaryArtifact } from "@/features/summary/schema";
import type { FlashcardArtifact } from "@/features/flashcards/schema";
import type { GlossaryArtifact } from "@/features/glossary/schema";
import type { MindmapArtifact } from "@/features/mindmap/schema";
import { setWorkspaceTab, type WorkspaceTab } from "./workspace-state";
import { useIsSplitView, ZoomStudyButton } from "./workspace-shell";

const MOBILE_TABS: { id: WorkspaceTab; label: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "concepts", label: "Cần nắm", icon: Lightbulb },
  { id: "chat", label: "Hỏi đáp", icon: MessageCircleQuestion },
  { id: "summary", label: "Tóm tắt", icon: FileText },
  { id: "quiz", label: "Quiz", icon: HelpCircle },
  { id: "flashcards", label: "Flashcard", icon: Layers },
  { id: "glossary", label: "Thuật ngữ", icon: BookOpen },
  { id: "mindmap", label: "Sơ đồ", icon: GitBranch },
];

const TAB_TITLES: Record<WorkspaceTab, { title: string; icon: typeof MessageCircleQuestion }> = {
  concepts: { title: "Điều cần nắm (Khái niệm cốt lõi)", icon: Lightbulb },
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
export function StudyPanel({
  initialArtifacts = {},
}: {
  initialArtifacts?: Record<string, unknown>;
}) {
  const { tab, isSplit, showStudy } = useIsSplitView();
  if (!showStudy) return null;

  const meta = TAB_TITLES[tab];
  const Icon = meta.icon;

  const initialConcepts = initialArtifacts["concepts"] as ConceptsArtifact | undefined;
  const initialSummaryBrief = initialArtifacts["summary:brief"] as SummaryArtifact | undefined;
  const initialFlashcards = initialArtifacts["flashcards"] as FlashcardArtifact | undefined;
  const initialGlossary = initialArtifacts["glossary"] as GlossaryArtifact | undefined;
  const initialMindmap = initialArtifacts["mindmap"] as MindmapArtifact | undefined;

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
          const active = tab === t.id;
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
        {tab === "concepts" && <ConceptsPanel initialArtifact={initialConcepts} />}
        {tab === "chat" && <ChatPanel />}
        {tab === "summary" && <SummaryPanel initialBrief={initialSummaryBrief} />}
        {tab === "quiz" && <QuizPanel />}
        {tab === "flashcards" && <FlashcardPanel initialArtifact={initialFlashcards} />}
        {tab === "glossary" && <GlossaryPanel initialArtifact={initialGlossary} />}
        {tab === "mindmap" && <MindmapPanel initialArtifact={initialMindmap} />}
      </div>
    </div>
  );
}
