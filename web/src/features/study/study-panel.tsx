"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileText, GitBranch, HelpCircle, Layers, Lightbulb, MessageCircleQuestion } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DocumentClassification } from "@/features/classification/classifier";
import { ConceptsPanel } from "@/features/concepts/components/concepts-panel";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import type { StoredChatMessage } from "@/features/chat/actions";
import { SummaryPanel } from "@/features/summary/components/summary-panel";
import { QuizPanel } from "@/features/quiz/components/quiz-panel";
import { FlashcardPanel } from "@/features/flashcards/components/flashcard-panel";
import { MindmapPanel } from "@/features/mindmap/components/mindmap-panel";
import type { ConceptsArtifact } from "@/features/concepts/schema";
import type { SummaryArtifact, SummaryLevel } from "@/features/summary/schema";
import type { FlashcardArtifact } from "@/features/flashcards/schema";
import type { MindmapArtifact } from "@/features/mindmap/schema";
import type { ExtractedExamBank } from "@/features/documents/types";
import type { QuizHistoryArtifact, SolvedExamArtifact } from "@/features/quiz/schema";
import {
  setWorkspaceTab,
  syncWorkspaceDocument,
  VALID_WORKSPACE_TABS,
  type WorkspaceTab,
} from "./workspace-state";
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
  flashcards: { title: "Thẻ nhớ Chủ động (SRS)", icon: Layers },
  mindmap: { title: "Sơ đồ tư duy", icon: GitBranch },
};

/**
 * Clean Study Workspace for `/app/documents/[id]`:
 * - Hydrates all cached artifacts from SSR so switching tabs/levels consumes 0 duplicate mount fetches.
 * - Supports `?tab=` URL deep-linking and cross-tab reactive updates via `workspace-state`.
 */
export function StudyPanel({
  documentId,
  documentTitle,
  initialTab,
  initialNote,
  initialClassification,
  initialHighlights,
  initialArtifacts = {},
}: {
  documentId?: string;
  documentTitle?: string;
  initialTab?: WorkspaceTab;
  initialNote?: string;
  initialClassification?: DocumentClassification | null;
  initialHighlights?: { text: string; unitLabel: string }[];
  initialArtifacts?: Record<string, unknown>;
}) {
  const searchParams = useSearchParams();
  const rawUrlTab = searchParams.get("tab");
  const effectiveInitialTab: WorkspaceTab | undefined =
    rawUrlTab && VALID_WORKSPACE_TABS.has(rawUrlTab)
      ? (rawUrlTab as WorkspaceTab)
      : initialTab;

  const { tab, isSplit, showStudy } = useIsSplitView();

  useEffect(() => {
    if (!documentId) return;
    syncWorkspaceDocument({
      documentId,
      initialTab: effectiveInitialTab,
      initialNote,
    });
  }, [documentId, effectiveInitialTab, initialNote]);

  useEffect(() => {
    if (effectiveInitialTab) {
      setWorkspaceTab(effectiveInitialTab);
    }
  }, [effectiveInitialTab]);

  const safeTab: WorkspaceTab = tab in TAB_TITLES ? tab : "chat";
  const [visited, setVisited] = useState<Record<WorkspaceTab, boolean>>(() => ({
    concepts: safeTab === "concepts" || initialTab === "concepts",
    chat: true,
    summary: safeTab === "summary" || initialTab === "summary",
    quiz: safeTab === "quiz" || initialTab === "quiz",
    flashcards: safeTab === "flashcards" || initialTab === "flashcards",
    mindmap: safeTab === "mindmap" || initialTab === "mindmap",
  }));

  if (!visited[safeTab]) {
    setVisited((prev) => ({ ...prev, [safeTab]: true }));
  }

  if (!showStudy) return null;

  const meta = TAB_TITLES[safeTab];
  const Icon = meta.icon;

  const initialConcepts = initialArtifacts["concepts"] as ConceptsArtifact | undefined;
  const initialSummaries: Partial<Record<SummaryLevel, SummaryArtifact>> = {
    brief: initialArtifacts["summary:brief"] as SummaryArtifact | undefined,
    section: initialArtifacts["summary:section"] as SummaryArtifact | undefined,
    detailed: initialArtifacts["summary:detailed"] as SummaryArtifact | undefined,
  };
  const initialFlashcards = initialArtifacts["flashcards"] as FlashcardArtifact | undefined;
  const initialMindmap = initialArtifacts["mindmap"] as MindmapArtifact | undefined;
  const initialExamBank = initialArtifacts["exam_bank"] as ExtractedExamBank | undefined;
  const initialSolvedExam = initialArtifacts["exam_solved:v1"] as SolvedExamArtifact | undefined;
  const initialQuizHistory = initialArtifacts["quiz_history"] as QuizHistoryArtifact | undefined;
  const chatHistoryRaw = initialArtifacts["chat_history"] as { messages?: StoredChatMessage[] } | undefined;
  const initialChatHistory = Array.isArray(chatHistoryRaw?.messages) ? chatHistoryRaw.messages : [];
  const examQuestionCount = (initialExamBank?.mcqs.length ?? 0) + (initialExamBank?.essays.length ?? 0);
  const hasExamBank = examQuestionCount >= 3;

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border border-border/75 bg-card studio-card transition-all",
        isSplit
          ? "h-[calc(100vh-8rem)] min-h-[560px] lg:sticky lg:top-16"
          : "min-h-[calc(100vh-8rem)]",
      )}
      data-testid="study-panel"
      data-layout-mode={isSplit ? "split" : "full"}
    >
      {/* Mobile-only switcher (<768px where Left Sidebar is hidden): sleek single-row scrollable pill bar with right fade cue */}
      <div className="relative shrink-0 border-b border-border/75 bg-muted/45 md:hidden">
        <div
          role="tablist"
          aria-label="Công cụ học tập (di động)"
          className="flex items-center gap-1 overflow-x-auto px-2 py-1.5 pr-8"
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
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-card/90 to-transparent"
        />
      </div>

      {/* Clean Pane Toolbar with Zoom/Split toggle */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/65 bg-muted/25 px-4 py-2">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
          <Icon className="size-3.5 text-primary" aria-hidden />
          <span>{meta.title}</span>
        </span>
        <ZoomStudyButton />
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col", isSplit ? "px-4 pt-3 pb-3.5" : "p-5 sm:p-6")}>
        {visited.concepts && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "concepts" && "hidden")}>
            <ConceptsPanel initialArtifact={initialConcepts} />
          </div>
        )}
        {visited.chat && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "chat" && "hidden")}>
            <ChatPanel
              documentTitle={documentTitle}
              initialHistory={initialChatHistory}
              initialClassification={initialClassification}
              initialHighlights={initialHighlights}
              hasExamBank={hasExamBank}
              examQuestionCount={examQuestionCount}
            />
          </div>
        )}
        {visited.summary && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "summary" && "hidden")}>
            <SummaryPanel
              initialBrief={initialSummaries.brief}
              initialSummaries={initialSummaries}
              examTruthUpdatedAt={initialSolvedExam?.updatedAt}
            />
          </div>
        )}
        {visited.quiz && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "quiz" && "hidden")}>
            <QuizPanel
              initialExamBank={initialExamBank}
              initialSolvedExam={initialSolvedExam}
              initialHistory={initialQuizHistory}
            />
          </div>
        )}
        {visited.flashcards && (
          <div className={cn("flex min-h-0 flex-1 flex-col", safeTab !== "flashcards" && "hidden")}>
            <FlashcardPanel
              documentTitle={documentTitle}
              initialArtifact={initialFlashcards}
              examTruthUpdatedAt={initialSolvedExam?.updatedAt}
            />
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
