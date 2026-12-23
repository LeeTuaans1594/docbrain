"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCw,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import {
  isArtifactStaleAfterOverride,
  setWorkspaceManualSplit,
  shouldIgnoreStudyShortcut,
  useWorkspaceState,
} from "@/features/study/workspace-state";
import {
  addCustomFlashcardAction,
  generateFlashcardsAction,
  reviewFlashcardAction,
} from "../actions";
import {
  cardsToAnkiCsv,
  FLASHCARD_QUALITY_META,
  type FlashcardArtifact,
  type FlashcardQuality,
  type FlashcardScheduleMode,
} from "../schema";

/**
 * F08: Active-Recall Flashcards with strict flip-before-rating discipline, Dual-Mode scheduling
 * (`SM-2 Dài hạn` vs `⚡ Nước rút 48h`), live cross-tab card sync, custom card creator, and Anki CSV export.
 */
export function FlashcardPanel({
  documentTitle,
  initialArtifact,
  examTruthUpdatedAt,
}: {
  documentTitle?: string;
  initialArtifact?: FlashcardArtifact;
  examTruthUpdatedAt?: string;
}) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { flashcardsRev, examTruthUpdatedAt: liveTruthAt } = useWorkspaceState();
  const [artifact, setArtifact] = useState<FlashcardArtifact | null>(initialArtifact ?? null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<FlashcardScheduleMode>("standard");
  const [loading, setLoading] = useState(!initialArtifact);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);
  const [customFront, setCustomFront] = useState("");
  const [customBack, setCustomBack] = useState("");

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

  // Sync immediately when cards are pushed from Reader selection (`+ Thẻ nhớ`) or missed Quiz questions
  useEffect(() => {
    if (flashcardsRev === 0) return;
    let active = true;
    void generateFlashcardsAction({ documentId: id, force: false }).then((res) => {
      if (active && res.ok) {
        setArtifact(res.artifact);
        setError(null);
      }
    });
    return () => {
      active = false;
    };
  }, [flashcardsRev, id]);

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });
  };

  async function handleReview(cardId: number, quality: FlashcardQuality) {
    if (!artifact || saving) return;
    setSaving(true);
    const res = await reviewFlashcardAction({ documentId: id, cardId, quality, mode: scheduleMode });
    setSaving(false);
    if (res.ok) {
      setArtifact(res.artifact);
      setFlipped(false);
      if (index < res.artifact.cards.length - 1) {
        setIndex((i) => i + 1);
      } else {
        toast.success("Đã hoàn thành lượt ôn qua toàn bộ thẻ trong tài liệu này!");
      }
    } else {
      toast.error(res.error);
    }
  }

  async function handleAddCustomCard(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await addCustomFlashcardAction({
      documentId: id,
      front: customFront,
      back: customBack,
    });
    setSaving(false);
    if (res.ok) {
      setArtifact(res.artifact);
      setIndex(0);
      setFlipped(false);
      setCustomFront("");
      setCustomBack("");
      setAddingOpen(false);
      toast.success("Đã thêm thẻ nhớ mới vào đầu danh sách!");
    } else {
      toast.error(res.error);
    }
  }

  function exportCsv() {
    if (!artifact) return;
    const title = documentTitle?.trim() || `docbrain-${id.slice(0, 8)}`;
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9\u00C0-\u1EF9]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50);
    const csv = cardsToAnkiCsv(artifact.cards, title);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Flashcards-${slug || id.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const cards = artifact?.cards ?? [];
  const safeIdx = Math.min(index, Math.max(0, cards.length - 1));
  const current = cards[safeIdx];

  // Keyboard shortcuts: Space to flip, ArrowLeft/Right to navigate, 1-4 to rate when flipped (IME-safe)
  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isSpace = e.code === "Space" || e.key === " ";
      const isNonCardBtn =
        isSpace &&
        (tag === "BUTTON" || tag === "A") &&
        target?.getAttribute("data-testid") !== "flashcard-card";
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
      } else if (e.key === "ArrowLeft") {
        setFlipped(false);
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        setFlipped(false);
        setIndex((i) => Math.min(cards.length - 1, i + 1));
      } else if (flipped && !saving) {
        if (e.key === "1") void handleReview(current.id, 1);
        else if (e.key === "2") void handleReview(current.id, 3);
        else if (e.key === "3") void handleReview(current.id, 4);
        else if (e.key === "4") void handleReview(current.id, 5);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, flipped, saving, cards.length, scheduleMode]);

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col gap-3.5" data-testid="flashcard-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Layers className="size-3.5 text-primary" aria-hidden />
            {cards.length > 0 ? (
              <span data-testid="flashcard-counter">
                Thẻ <b className="font-mono text-foreground">{safeIdx + 1}</b> /{" "}
                <span className="font-mono">{cards.length}</span>
              </span>
            ) : (
              <span>Thẻ ghi nhớ chủ động</span>
            )}
          </span>

          {/* Dual-Mode Scheduler Switch: Long-Term SM-2 vs 48-Hour Exam Sprint */}
          <div
            className="inline-flex rounded-lg border border-border/80 bg-muted/50 p-0.5 text-[11px]"
            role="group"
            aria-label="Chế độ lịch ôn tập"
          >
            <button
              type="button"
              data-testid="flashcard-mode-standard"
              onClick={() => setScheduleMode("standard")}
              className={cn(
                "whitespace-nowrap rounded-md px-2 py-0.5 font-medium transition-colors",
                scheduleMode === "standard"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
              title="Giãn cách dài hạn cả học kỳ (1 ngày → 6 ngày → nhân hệ số EF)"
            >
              SM-2 Dài hạn
            </button>
            <button
              type="button"
              data-testid="flashcard-mode-sprint"
              onClick={() => setScheduleMode("sprint")}
              className={cn(
                "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 font-medium transition-colors",
                scheduleMode === "sprint"
                  ? "bg-amber-500/15 text-amber-900 shadow-2xs dark:text-amber-200"
                  : "text-muted-foreground hover:text-foreground",
              )}
              title="Chế độ ôn nước rút 48h trước ngày thi (10 phút → 1 giờ → 6 giờ → 1 ngày)"
            >
              <Zap className="size-3 text-amber-600 dark:text-amber-400" aria-hidden /> Nước rút 48h
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            data-testid="flashcard-add-toggle"
            onClick={() => setAddingOpen((v) => !v)}
          >
            <Plus className="size-3" /> Tự thêm thẻ
          </Button>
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

      {addingOpen && (
        <form
          onSubmit={(e) => void handleAddCustomCard(e)}
          className="space-y-2.5 rounded-xl border border-primary/25 bg-primary/[0.04] p-3.5 text-xs"
          data-testid="flashcard-custom-form"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              required
              value={customFront}
              onChange={(e) => setCustomFront(e.target.value)}
              placeholder="Mặt trước: Câu hỏi / Thuật ngữ cần nhớ…"
              className="h-8 rounded-lg border bg-background px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <input
              type="text"
              required
              value={customBack}
              onChange={(e) => setCustomBack(e.target.value)}
              placeholder="Mặt sau: Đáp án / Công thức / Định nghĩa…"
              className="h-8 rounded-lg border bg-background px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="flex justify-end gap-1.5">
            <Button type="button" variant="ghost" size="xs" onClick={() => setAddingOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" size="xs" disabled={saving}>
              Lưu thẻ mới
            </Button>
          </div>
        </form>
      )}

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1" aria-live="polite">
        {artifact &&
          !loading &&
          isArtifactStaleAfterOverride(artifact.generatedAt, liveTruthAt ?? examTruthUpdatedAt) && (
            <div
              data-testid="flashcards-stale-override-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-950 dark:text-amber-200"
            >
              <span>Đáp án đề vừa được cập nhật thủ công — tạo lại để đồng bộ bộ thẻ nhớ này.</span>
              <Button type="button" size="xs" variant="outline" onClick={() => void load(true)}>
                Tạo lại ngay
              </Button>
            </div>
          )}
        {loading && (
          <div className="space-y-4 py-2" data-testid="flashcard-loading">
            <div className="h-56 animate-pulse rounded-2xl border border-border/70 bg-muted/45" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-14 animate-pulse rounded-xl border border-border/60 bg-muted/35" />
              ))}
            </div>
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang tạo bộ thẻ ghi nhớ chủ động phủ đều tài liệu…
            </p>
          </div>
        )}
        {!loading && error && (
          <p
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            data-testid="flashcard-error"
          >
            {error}
          </p>
        )}
        {!loading && !error && current && (
          <div className="space-y-4">
            <button
              type="button"
              data-testid="flashcard-card"
              onClick={() => setFlipped((f) => !f)}
              className={cn(
                "flex min-h-56 w-full flex-col justify-between rounded-2xl border bg-background p-6 text-left shadow-2xs transition-colors",
                flipped ? "border-primary/45 ring-1 ring-primary/15" : "hover:border-primary/45",
              )}
            >
              <div className="flex w-full items-center justify-between text-xs text-muted-foreground">
                <span className="font-semibold tracking-wide text-primary" data-testid="flashcard-side">
                  {flipped ? "Mặt sau · Đáp án chuẩn" : "Mặt trước · Tự truy xuất trong đầu"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <RotateCw className="size-3" aria-hidden /> {flipped ? "Lật lại câu hỏi" : "Bấm hoặc nhấn Space để lật"}
                </span>
              </div>

              <div className="my-5 space-y-3">
                <p
                  className={cn(
                    "whitespace-pre-line font-serif leading-7 text-foreground",
                    flipped ? "text-sm text-muted-foreground" : "text-base font-medium sm:text-lg",
                  )}
                  data-testid="flashcard-text"
                >
                  {flipped ? current.back : current.front}
                </p>
                {!flipped && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
                    Hãy tự nhẩm câu trả lời trước khi lật thẻ để kích hoạt trí nhớ chủ động (Active Recall).
                  </p>
                )}
              </div>

              <div className="flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
                <span data-testid="flashcard-schedule" className="font-mono text-[11px]">
                  {scheduleMode === "sprint" ? "Nước rút 48h" : "Chu kỳ SM-2"}:{" "}
                  {current.intervalDays === 0 ? "Ôn trong ngày" : `${current.intervalDays} ngày`} · EF{" "}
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

            {/* Active Recall Gate: show 4 rating buttons ONLY after flipping the card */}
            {flipped ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Chấm mức độ nhớ của bạn (phím <kbd className="rounded border px-1 font-mono text-[10px]">1–4</kbd>):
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
                        "flex flex-col items-center gap-0.5 rounded-xl border px-3 py-2 text-xs transition-colors",
                        m.tone,
                      )}
                    >
                      <span className="flex items-center gap-1.5 font-semibold">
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
                  size="sm"
                  data-testid="flashcard-reveal-btn"
                  onClick={() => setFlipped(true)}
                  className="min-w-[190px] gap-2"
                >
                  <RotateCw className="size-3.5" aria-hidden /> Hiện đáp án (Phím Space)
                </Button>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="flashcard-prev"
                disabled={safeIdx === 0}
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
                disabled={safeIdx >= cards.length - 1}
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
