"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Layers, Loader2, RefreshCw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { setWorkspaceManualSplit } from "@/features/study/workspace-state";
import { generateFlashcardsAction, reviewFlashcardAction } from "../actions";
import {
  cardsToAnkiCsv,
  FLASHCARD_QUALITY_META,
  type FlashcardArtifact,
  type FlashcardQuality,
} from "../schema";

/** F08: Flashcards with flip card UI, SM-2 spaced repetition scheduling, and CSV/Anki export. */
export function FlashcardPanel({ initialArtifact }: { initialArtifact?: FlashcardArtifact }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [artifact, setArtifact] = useState<FlashcardArtifact | null>(initialArtifact ?? null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(!initialArtifact);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      const res = await generateFlashcardsAction({ documentId: id, force });
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setArtifact(res.artifact);
      setIndex(0);
      setFlipped(false);
    },
    [id],
  );

  useEffect(() => {
    if (initialArtifact) return;
    let active = true;
    void generateFlashcardsAction({ documentId: id, force: false }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) setError(res.error);
      else setArtifact(res.artifact);
    });
    return () => {
      active = false;
    };
  }, [id, initialArtifact]);

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });
  };

  async function handleReview(cardId: number, quality: FlashcardQuality) {
    if (!artifact || saving) return;
    setSaving(true);
    const res = await reviewFlashcardAction({ documentId: id, cardId, quality });
    setSaving(false);
    if (res.ok) {
      setArtifact(res.artifact);
      setFlipped(false);
      if (index < res.artifact.cards.length - 1) {
        setIndex((i) => i + 1);
      }
    }
  }

  function exportCsv() {
    if (!artifact) return;
    const csv = cardsToAnkiCsv(artifact.cards, `docbrain-${id}`);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `docbrain-flashcards-${id.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const cards = artifact?.cards ?? [];
  const current = cards[index];

  // Keyboard shortcuts: Space to flip, ArrowLeft/Right to navigate, 1-4 to rate SM-2
  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowLeft") {
        setFlipped(false);
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        setFlipped(false);
        setIndex((i) => Math.min(cards.length - 1, i + 1));
      } else if (flipped) {
        if (e.key === "1") void handleReview(current.id, 1);
        else if (e.key === "2") void handleReview(current.id, 3);
        else if (e.key === "3") void handleReview(current.id, 4);
        else if (e.key === "4") void handleReview(current.id, 5);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, flipped, cards.length]);

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col gap-4" data-testid="flashcard-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Layers className="size-3.5 text-primary" aria-hidden />
          {cards.length > 0 ? (
            <span data-testid="flashcard-counter">
              Thẻ <b className="font-mono text-foreground">{index + 1}</b> / <span className="font-mono">{cards.length}</span>
              <span className="hidden text-muted-foreground sm:inline"> · Phím tắt: Space lật, 1–4 chấm điểm</span>
            </span>
          ) : (
            <span>Lặp lại ngắt quãng SuperMemo-2</span>
          )}
        </span>
        <div className="flex items-center gap-1.5">
          {cards.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              data-testid="flashcard-export-csv"
              onClick={exportCsv}
              title="Tải file CSV chuẩn UTF-8 để nhập vào Anki hoặc Excel"
            >
              <Download className="size-3" /> Xuất CSV/Anki
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="xs"
            data-testid="flashcard-regenerate"
            disabled={loading}
            onClick={() => void load(true)}
            title="Yêu cầu AI tạo lại bộ thẻ mới"
          >
            <RefreshCw className={cn("size-3", loading && "animate-spin")} /> Tạo lại
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="space-y-4 py-2" data-testid="flashcard-loading">
            <div className="h-56 animate-pulse rounded-2xl border border-border/70 bg-muted/45" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-14 animate-pulse rounded-xl border border-border/60 bg-muted/35" />
              ))}
            </div>
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang tạo bộ thẻ ghi nhớ từ tài liệu…
            </p>
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" data-testid="flashcard-error">
            {error}
          </p>
        )}
        {!loading && !error && current && (
          <div className="space-y-4">
            <button
              type="button"
              data-testid="flashcard-card"
              onClick={() => setFlipped((f) => !f)}
              className="flex min-h-56 w-full flex-col justify-between rounded-2xl border bg-background p-6 text-left shadow-2xs transition-colors hover:border-primary/50"
            >
              <div className="flex w-full items-center justify-between text-xs text-muted-foreground">
                <span className="font-semibold tracking-wide text-primary" data-testid="flashcard-side">
                  {flipped ? "Mặt sau · Đáp án" : "Mặt trước · Câu hỏi"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <RotateCw className="size-3" aria-hidden /> Bấm để lật thẻ
                </span>
              </div>
              <p className="my-6 font-serif text-base font-medium leading-7 sm:text-lg" data-testid="flashcard-text">
                {flipped ? current.back : current.front}
              </p>
              <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
                <span data-testid="flashcard-schedule">
                  Chu kỳ SM-2: {current.intervalDays === 0 ? "Hôm nay" : `${current.intervalDays} ngày`} · EF{" "}
                  {current.easeFactor}
                </span>
                <span
                  role="button"
                  tabIndex={0}
                  data-testid="citation"
                  onClick={(e) => {
                    e.stopPropagation();
                    openSource(current.source);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.stopPropagation();
                      openSource(current.source);
                    }
                  }}
                  className="shrink-0 whitespace-nowrap rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-xs font-medium text-primary hover:bg-primary/20"
                  title={`${current.source.label} — ${current.source.snippet} (Bấm để mở trang gốc đối chiếu)`}
                >
                  {shortCiteLabel(current.source.label, current.source.unitStart)}
                </span>
              </div>
            </button>

            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Đánh giá mức độ nhớ để lên lịch ôn tập ngắt quãng (SM-2):
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Đánh giá mức độ nhớ">
                {FLASHCARD_QUALITY_META.map((m) => (
                  <button
                    key={m.quality}
                    type="button"
                    disabled={saving}
                    data-testid={`flashcard-rate-${m.quality}`}
                    onClick={() => void handleReview(current.id, m.quality)}
                    className={cn(
                      "flex flex-col items-center rounded-xl border px-3 py-2 text-xs transition-colors",
                      m.tone,
                    )}
                  >
                    <span className="font-semibold">{m.label}</span>
                    <span className="text-[11px] opacity-80">{m.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="flashcard-prev"
                disabled={index === 0}
                onClick={() => {
                  setIndex((i) => Math.max(0, i - 1));
                  setFlipped(false);
                }}
              >
                <ChevronLeft className="size-3.5" /> Thẻ trước
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="flashcard-next"
                disabled={index >= cards.length - 1}
                onClick={() => {
                  setIndex((i) => Math.min(cards.length - 1, i + 1));
                  setFlipped(false);
                }}
              >
                Thẻ tiếp <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
