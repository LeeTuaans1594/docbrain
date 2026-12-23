"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, FileText, Keyboard, Layers, List, RotateCw, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { shortCiteLabel } from "@/features/chat/citations";
import { reviewFlashcardAction } from "../actions";
import { shouldIgnoreStudyShortcut } from "@/features/study/workspace-state";
import { FLASHCARD_QUALITY_META, type FlashcardQuality, type FlashcardScheduleMode } from "../schema";
import type { DueFlashcardEntry } from "../service";

export function ReviewDeckClient({
  initialDue,
  totalCards,
}: {
  initialDue: DueFlashcardEntry[];
  totalCards: number;
}) {
  const [queue, setQueue] = useState<DueFlashcardEntry[]>(initialDue);
  const [completed, setCompleted] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<"focus" | "list">("focus");
  const [scheduleMode, setScheduleMode] = useState<FlashcardScheduleMode>("standard");

  const current = queue[0] ?? null;
  const totalSession = completed + queue.length;
  const progressPct = totalSession > 0 ? Math.round((completed / totalSession) * 100) : 100;

  const rate = useCallback(
    async (quality: FlashcardQuality) => {
      if (!current || saving) return;
      setSaving(true);
      const entry = current;
      const prevQueue = queue;
      const prevCompleted = completed;
      // Optimistically advance the queue for snappy zero-wait UX (rollback safely if save fails)
      setFlipped(false);
      if (quality === 1) {
        // Forgot -> re-queue at the end of today's session so student masters it
        setQueue((prev) => [...prev.slice(1), entry]);
      } else {
        setQueue((prev) => prev.slice(1));
        setCompleted((c) => c + 1);
      }

      const res = await reviewFlashcardAction({
        documentId: entry.documentId,
        cardId: entry.card.id,
        quality,
        mode: scheduleMode,
      });
      setSaving(false);
      if (!res.ok) {
        setQueue(prevQueue);
        setCompleted(prevCompleted);
        toast.error(res.error);
      }
    },
    [current, saving, scheduleMode, queue, completed],
  );

  // Keyboard shortcuts: Space to flip, 1-4 to rate when flipped (IME-safe + focus-guarded)
  useEffect(() => {
    if (viewMode !== "focus" || !current) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isSpace = e.code === "Space" || e.key === " ";
      const isNonCardBtn =
        isSpace &&
        (tag === "BUTTON" || tag === "A") &&
        target?.getAttribute("data-testid") !== "review-card";
      if (
        shouldIgnoreStudyShortcut({
          isComposing: e.isComposing,
          repeat: e.repeat,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          targetTag: tag,
          isContentEditable: target?.isContentEditable,
          isNonCardInteractive: isNonCardBtn,
        })
      ) {
        return;
      }
      if (isSpace) {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && !saving) {
        if (e.key === "1") void rate(1);
        else if (e.key === "2") void rate(3);
        else if (e.key === "3") void rate(4);
        else if (e.key === "4") void rate(5);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewMode, current, flipped, saving, rate]);

  if (!current) {
    return (
      <div
        className="mx-auto max-w-xl rounded-2xl border border-emerald-500/25 bg-card p-10 text-center studio-card"
        data-testid="review-all-done"
      >
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="size-6" aria-hidden />
        </div>
        <h2 className="font-serif text-lg font-semibold tracking-tight text-foreground">
          Xuất sắc! Đã hoàn thành toàn bộ thẻ đến hạn hôm nay
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Bạn đã ôn xong {completed > 0 ? `${completed} thẻ trong phiên này` : `toàn bộ ${totalCards} thẻ`}. Thuật toán
          SM-2 sẽ tự động nhắc lại đúng thời điểm trước khi bạn quên.
        </p>
        <div className="mt-5 flex justify-center gap-2.5">
          <Button asChild>
            <Link href="/app/documents">Quay lại Thư viện</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/app">Về Bảng điều khiển</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="review-due-list">
      {/* Top Progress & Mode Switcher */}
      <div className="mx-auto max-w-2xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs" aria-live="polite">
          <span className="font-medium text-foreground" data-testid="review-progress-text">
            Đã ôn <span className="font-mono font-semibold text-primary">{completed}</span> /{" "}
            <span className="font-mono">{totalSession}</span> thẻ · Còn{" "}
            <span className="font-mono font-semibold">{queue.length}</span> thẻ
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:inline-flex">
              <Keyboard className="size-3.5" aria-hidden /> Space: lật · 1–4: chấm điểm
            </span>
            <button
              type="button"
              data-testid="review-sprint-toggle"
              onClick={() => setScheduleMode((m) => (m === "standard" ? "sprint" : "standard"))}
              title="Bật chế độ ôn nước rút 48h trước ngày thi (10 phút → 1 giờ → 6 giờ → 1 ngày)"
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                scheduleMode === "sprint"
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                  : "border-border/80 bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <Zap className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
              {scheduleMode === "sprint" ? "Đang bật Nước rút 48h" : "SM-2 Dài hạn"}
            </button>
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === "focus" ? "list" : "focus"))}
              className="inline-flex items-center gap-1 rounded-lg border border-border/80 bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {viewMode === "focus" ? (
                <>
                  <List className="size-3.5" aria-hidden /> Xem danh sách
                </>
              ) : (
                <>
                  <Layers className="size-3.5" aria-hidden /> Chế độ tập trung
                </>
              )}
            </button>
          </div>
        </div>
        <Progress value={progressPct} className="h-2" />
      </div>

      {viewMode === "focus" ? (
        <div className="mx-auto max-w-2xl space-y-4">
          {/* Focused Active Recall Card (header citation kept outside role="button" for valid HTML/A11y) */}
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-5 py-3 text-xs sm:px-7">
              <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-muted-foreground">
                <FileText className="size-3.5 shrink-0 text-primary" aria-hidden />
                <span className="truncate">{current.documentTitle}</span>
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  data-testid="review-card-side"
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                    flipped
                      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                      : "bg-primary/10 text-primary",
                  )}
                >
                  {flipped ? "Mặt sau · Đáp án" : "Mặt trước · Tự nhẩm"}
                </span>
                <Link
                  href={`/app/documents/${current.documentId}?u=${current.card.source.unitStart}&q=${encodeURIComponent(current.card.source.snippet)}`}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-medium text-primary hover:bg-primary/20"
                  title="Mở tài liệu gốc tại đoạn này"
                >
                  <BookOpen className="size-3" aria-hidden />
                  {shortCiteLabel(current.card.source.label, current.card.source.unitStart)}
                </Link>
              </div>
            </div>

            <div
              role="button"
              tabIndex={0}
              data-testid="review-focus-card"
              onClick={() => setFlipped((f) => !f)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setFlipped((f) => !f);
              }}
              className={cn(
                "group relative flex min-h-[240px] cursor-pointer flex-col justify-between p-6 transition-colors sm:p-8",
                flipped ? "bg-primary/[0.03]" : "hover:bg-muted/20",
              )}
            >
              <div className="my-4 space-y-4">
                <p className="text-lg font-semibold leading-snug tracking-tight text-foreground sm:text-xl">
                  {current.card.front}
                </p>

              {flipped ? (
                <div
                  data-testid="review-card-answer"
                  className="rounded-xl border border-primary/15 bg-muted/40 p-4 text-sm leading-relaxed text-foreground"
                >
                  {current.card.back}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Sparkles className="size-3.5 text-primary" aria-hidden />
                  <span>Hãy tự trả lời trong đầu trước, sau đó bấm vào thẻ hoặc nhấn phím Space để xem đáp án.</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
              <span className="font-mono">
                SM-2: EF {current.card.easeFactor} · Chu kỳ {current.card.intervalDays} ngày
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-primary">
                <RotateCw className="size-3" aria-hidden /> {flipped ? "Lật lại câu hỏi" : "Xem đáp án (Space)"}
              </span>
            </div>
            </div>
          </div>

          {/* SM-2 Rating Controls (only shown after flipping so student recalls first!) */}
          {flipped ? (
            <div className="space-y-2" data-testid="review-sm2-controls">
              <p className="text-center text-xs text-muted-foreground">
                Mức độ ghi nhớ của bạn với thẻ này?
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {FLASHCARD_QUALITY_META.map((m) => (
                  <button
                    key={m.quality}
                    type="button"
                    disabled={saving}
                    data-testid={`review-rate-${m.quality}`}
                    onClick={() => void rate(m.quality)}
                    className={cn(
                      "flex flex-col items-center gap-0.5 rounded-xl border px-3 py-2.5 text-center transition-colors disabled:opacity-50",
                      m.tone,
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-semibold">
                      <kbd className="rounded bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">
                        {m.keyHint}
                      </kbd>
                      {m.label}
                    </span>
                    <span className="font-mono text-[11px] opacity-85">
                      {scheduleMode === "sprint" ? m.sprintHint : m.hint}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex justify-center">
              <Button
                type="button"
                size="lg"
                data-testid="review-reveal-btn"
                onClick={() => setFlipped(true)}
                className="min-w-[200px] gap-2"
              >
                <RotateCw className="size-4" aria-hidden /> Hiện đáp án (Space)
              </Button>
            </div>
          )}
        </div>
      ) : (
        /* Optional compact queue overview (answers stay hidden until clicked) */
        <ul className="mx-auto max-w-3xl divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/70 bg-card">
          {queue.map((item, idx) => (
            <li key={`${item.documentId}-${item.card.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">
                  <span className="mr-2 font-mono text-xs text-muted-foreground">#{idx + 1}</span>
                  {item.card.front}
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {item.documentTitle} · {shortCiteLabel(item.card.source.label, item.card.source.unitStart)}
                </p>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  setQueue((prev) => [item, ...prev.filter((x) => x !== item)]);
                  setFlipped(false);
                  setViewMode("focus");
                }}
              >
                Ôn thẻ này
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
