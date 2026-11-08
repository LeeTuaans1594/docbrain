"use client";

import { useState } from "react";
import { FileText, HelpCircle, MessageCircleQuestion } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ChatPanel } from "@/features/chat/components/chat-panel";
import { SummaryPanel } from "@/features/summary/components/summary-panel";
import { QuizPanel } from "@/features/quiz/components/quiz-panel";

type StudyTab = "chat" | "summary" | "quiz";

const TABS: { id: StudyTab; label: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "chat", label: "Hỏi đáp", icon: MessageCircleQuestion },
  { id: "summary", label: "Tóm tắt", icon: FileText },
  { id: "quiz", label: "Quiz", icon: HelpCircle },
];

/**
 * Right-hand study workspace for `/app/documents/[id]`: switches between
 * Grounded Q&A (F05), Multi-level Summary (F04), and MCQ Quiz (F06).
 */
export function StudyPanel() {
  const [tab, setTab] = useState<StudyTab>("chat");

  return (
    <div className="flex h-[75vh] flex-col gap-2 xl:sticky xl:top-20" data-testid="study-panel">
      <div
        role="tablist"
        aria-label="Công cụ học tập"
        className="grid grid-cols-3 gap-1 rounded-lg border bg-muted/50 p-1"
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
                "flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
                active ? "bg-background text-primary shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <t.icon className="size-3.5" aria-hidden />
              {t.label}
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
    </div>
  );
}

