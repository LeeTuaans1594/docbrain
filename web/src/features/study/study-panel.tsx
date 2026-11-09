"use client";

import { useState } from "react";
import { BookOpen, FileText, GitBranch, HelpCircle, Layers, MessageCircleQuestion } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { SummaryPanel } from "@/features/summary/components/summary-panel";
import { QuizPanel } from "@/features/quiz/components/quiz-panel";
import { FlashcardPanel } from "@/features/flashcards/components/flashcard-panel";
import { GlossaryPanel } from "@/features/glossary/components/glossary-panel";
import { MindmapPanel } from "@/features/mindmap/components/mindmap-panel";

type StudyTab = "chat" | "summary" | "quiz" | "flashcards" | "glossary" | "mindmap";

const TABS: { id: StudyTab; label: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "chat", label: "Hỏi đáp", icon: MessageCircleQuestion },
  { id: "summary", label: "Tóm tắt", icon: FileText },
  { id: "quiz", label: "Quiz", icon: HelpCircle },
  { id: "flashcards", label: "Flashcard", icon: Layers },
  { id: "glossary", label: "Thuật ngữ", icon: BookOpen },
  { id: "mindmap", label: "Sơ đồ", icon: GitBranch },
];

/**
 * Unified Study Desk for `/app/documents/[id]`: single elevated surface with integrated
 * 6-tool header bar (eliminating redundant nested Card-in-Card borders).
 */
export function StudyPanel() {
  const [tab, setTab] = useState<StudyTab>("chat");

  return (
    <div
      className="flex h-[calc(100vh-5.5rem)] min-h-[560px] flex-col overflow-hidden rounded-xl border bg-card shadow-2xs lg:sticky lg:top-18"
      data-testid="study-panel"
    >
      <div
        role="tablist"
        aria-label="Công cụ học tập"
        className="grid shrink-0 grid-cols-3 gap-1 border-b bg-muted/40 p-1.5 sm:grid-cols-6"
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
              onClick={() => setTab(t.id)}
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

      <div className="flex min-h-0 flex-1 flex-col p-3.5 sm:p-4">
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
