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

const TABS: { id: StudyTab; label: string; subtitle: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "chat", label: "Hỏi đáp", subtitle: "Hỏi đáp bám sát tài liệu & Hỏi chéo theo nhãn chủ đề AI", icon: MessageCircleQuestion },
  { id: "summary", label: "Tóm tắt", subtitle: "Tóm tắt học thuật 3 cấp độ kèm kiểm chứng NLI", icon: FileText },
  { id: "quiz", label: "Quiz", subtitle: "Trắc nghiệm tự động theo độ khó kèm giải thích trích nguồn", icon: HelpCircle },
  { id: "flashcards", label: "Flashcard", subtitle: "Thẻ ghi nhớ lật 2 mặt tích hợp lịch ôn ngắt quãng SM-2", icon: Layers },
  { id: "glossary", label: "Thuật ngữ", subtitle: "Từ điển thuật ngữ song ngữ Việt – Anh trích xuất tự động", icon: BookOpen },
  { id: "mindmap", label: "Sơ đồ", subtitle: "Sơ đồ tư duy phân cấp chương mục liên kết trực tiếp trang gốc", icon: GitBranch },
];

/**
 * Adaptive Study Desk for `/app/documents/[id]`:
 * - Synced with the Left Sidebar's "Công cụ tài liệu" section.
 * - Expands to full workspace width for Summary, Quiz, Flashcards, Glossary, and Mindmap
 *   so no tool is crowded, while automatically opening the side-by-side Reader when a citation is clicked.
 */
export function StudyPanel() {
  const { tab: rawTab, isSplit } = useIsSplitView();
  const tab: StudyTab = rawTab === "reader" ? "chat" : rawTab;
  const activeMeta = TABS.find((t) => t.id === tab) ?? TABS[0];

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
      {/* Top quick-switcher bar (keeps all data-testid="tab-*" accessible and shows tool context) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/35 px-3 py-2">
        <div
          role="tablist"
          aria-label="Công cụ học tập"
          className="grid w-full grid-cols-3 gap-1 sm:w-auto sm:grid-cols-6"
        >
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`tab-${t.id}`}
                onClick={() => setWorkspaceTab(t.id)}
                className={cn(
                  "flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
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
        {!isSplit && (
          <span className="hidden text-xs text-muted-foreground xl:inline">{activeMeta.subtitle}</span>
        )}
      </div>

      <div className={cn("flex min-h-0 flex-1 flex-col", isSplit ? "p-3.5 sm:p-4" : "p-4 sm:p-6")}>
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
