"use client";

import { useState } from "react";
import { BookOpen, FileText, GitBranch, HelpCircle, Layers, MessageCircleQuestion } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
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
 * Right-hand study workspace for `/app/documents/[id]`: switches between
 * Grounded Q&A (F05), Multi-level Summary (F04), and MCQ Quiz (F06).
 */
export function StudyPanel() {
  const [tab, setTab] = useState<StudyTab>("chat");

  return (
    <div className="flex h-[78vh] flex-col gap-2 lg:sticky lg:top-20" data-testid="study-panel">
      <div
        role="tablist"
        aria-label="Công cụ học tập"
        className="grid grid-cols-3 gap-1 rounded-lg border bg-muted/50 p-1 sm:grid-cols-6"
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
                "flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                active ? "bg-background text-primary shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <t.icon className="size-3.5 shrink-0" aria-hidden />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "chat" && <ChatPanel />}
      {tab === "summary" && (
        <Card className="flex min-h-0 flex-1 flex-col">
          <CardContent className="flex min-h-0 flex-1 flex-col p-3">
            <SummaryPanel />
          </CardContent>
        </Card>
      )}
      {tab === "quiz" && (
        <Card className="flex min-h-0 flex-1 flex-col">
          <CardContent className="flex min-h-0 flex-1 flex-col p-3">
            <QuizPanel />
          </CardContent>
        </Card>
      )}
      {tab === "flashcards" && (
        <Card className="flex min-h-0 flex-1 flex-col">
          <CardContent className="flex min-h-0 flex-1 flex-col p-3">
            <FlashcardPanel />
          </CardContent>
        </Card>
      )}
      {tab === "glossary" && (
        <Card className="flex min-h-0 flex-1 flex-col">
          <CardContent className="flex min-h-0 flex-1 flex-col p-3">
            <GlossaryPanel />
          </CardContent>
        </Card>
      )}
      {tab === "mindmap" && (
        <Card className="flex min-h-0 flex-1 flex-col">
          <CardContent className="flex min-h-0 flex-1 flex-col p-3">
            <MindmapPanel />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

