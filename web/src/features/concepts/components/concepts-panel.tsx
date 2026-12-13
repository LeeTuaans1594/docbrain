"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Lightbulb,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { setWorkspaceManualSplit, setWorkspaceTab } from "@/features/study/workspace-state";
import { evaluateFeynmanAction, loadConceptsAction, setConceptStatusAction } from "../actions";
import {
  computeConceptMastery,
  type ConceptItem,
  type ConceptMasteryStatus,
  type ConceptsArtifact,
} from "../schema";

type FilterMode = "all" | "weak" | "untested" | "mastered";

export function ConceptsPanel({ initialArtifact }: { initialArtifact?: ConceptsArtifact }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [artifact, setArtifact] = useState<ConceptsArtifact | null>(initialArtifact ?? null);
  const [cached, setCached] = useState(Boolean(initialArtifact));
  const [loading, setLoading] = useState(!initialArtifact);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [feynmanDrafts, setFeynmanDrafts] = useState<Record<number, string>>({});
  const [gradingId, setGradingId] = useState<number | null>(null);

  async function load(force = false) {
    setLoading(true);
    setError(null);
    const res = await loadConceptsAction({ documentId: id, force });
    setLoading(false);
    if (res.ok) {
      setArtifact(res.artifact);
      setCached(res.cached);
    } else {
      setError(res.error);
    }
  }

  useEffect(() => {
    if (initialArtifact) return;
    let active = true;
    void loadConceptsAction({ documentId: id, force: false }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setArtifact(res.artifact);
        setCached(res.cached);
      } else {
        setError(res.error);
      }
    });
    return () => {
      active = false;
    };
  }, [id, initialArtifact]);

  const stats = useMemo(
    () => computeConceptMastery(artifact?.concepts ?? []),
    [artifact],
  );

  const visibleConcepts = useMemo(() => {
    const list = artifact?.concepts ?? [];
    if (filter === "all") return list;
    return list.filter((c) => c.status === filter);
  }, [artifact, filter]);

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });
  };

  async function toggleStatus(item: ConceptItem, status: ConceptMasteryStatus) {
    if (updatingId !== null) return;
    setUpdatingId(item.id);
    const res = await setConceptStatusAction({
      documentId: id,
      conceptId: item.id,
      status,
    });
    setUpdatingId(null);
    if (res.ok) {
      setArtifact(res.artifact);
    } else {
      toast.error(res.error);
    }
  }

  async function submitFeynman(item: ConceptItem) {
    const explanation = (feynmanDrafts[item.id] ?? "").trim();
    if (explanation.length < 10) {
      toast.error("Hãy viết ít nhất 10 ký tự giải thích theo lời của bạn.");
      return;
    }
    setGradingId(item.id);
    const res = await evaluateFeynmanAction({
      documentId: id,
      conceptId: item.id,
      explanation,
    });
    setGradingId(null);
    if (res.ok) {
      setArtifact(res.artifact);
      toast.success(`Điểm Feynman: ${res.result.score}/100`);
    } else {
      toast.error(res.error);
    }
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col gap-4" data-testid="concepts-panel">
      {/* Top Mastery Summary Bar (no duplicate heading; StudyPanel toolbar already names the active tool) */}
      <div className="rounded-2xl border border-border/75 bg-muted/40 p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-2 text-xs">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0 flex-1">
              <span className="font-medium leading-relaxed text-foreground">
                {artifact?.summaryLine ?? "Danh sách luận điểm & khái niệm trọng tâm trích xuất từ toàn bộ tài liệu"}
              </span>
              {cached && (
                <span className="ml-2 inline-block whitespace-nowrap rounded-full border border-border bg-card px-2 py-0.5 text-[10.5px] text-muted-foreground">
                  Đã lưu
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setWorkspaceTab("quiz")}
            >
              Luyện Quiz ngay
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={loading}
              onClick={() => void load(true)}
              title="Trích xuất lại danh sách khái niệm cốt lõi"
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Tạo lại
            </Button>
          </div>
        </div>

        {artifact && stats.total > 0 && (
          <div className="mt-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground" data-testid="concepts-mastery-summary">
                Tiến độ nắm vững:{" "}
                <span className="font-mono font-semibold text-primary">
                  {stats.mastered}/{stats.total} ({stats.percent}%)
                </span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", label: `Tất cả (${stats.total})` },
                    { id: "weak", label: `Cần ôn (${stats.weak})` },
                    { id: "untested", label: `Chưa ôn (${stats.untested})` },
                    { id: "mastered", label: `Đã nắm (${stats.mastered})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={cn(
                      "inline-flex min-h-7 items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                      filter === f.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/80 bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <Progress value={stats.percent} className="h-2" />
          </div>
        )}
      </div>

      {/* Content Area */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="space-y-3 py-1" data-testid="concepts-loading">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 animate-pulse rounded-2xl border border-border/60 bg-muted/40" />
            ))}
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang phân tích toàn bộ tài liệu để rút ra các khái niệm cốt lõi…
            </p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-xl border border-destructive/25 bg-destructive/8 p-4 text-sm text-destructive" role="alert">
            {error}
          </div>
        )}

        {!loading && !error && visibleConcepts.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Không có khái niệm nào trong mục lọc này.
          </p>
        )}

        {!loading &&
          !error &&
          visibleConcepts.map((c) => {
            const isExpanded = expandedId === c.id;
            return (
              <article
                key={c.id}
                data-testid={`concept-card-${c.id}`}
                className={cn(
                  "rounded-2xl border bg-card p-4 transition-colors",
                  c.status === "mastered"
                    ? "border-emerald-500/30 bg-emerald-500/[0.03]"
                    : c.status === "weak"
                      ? "border-amber-500/35 bg-amber-500/[0.04]"
                      : "border-border/75",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                        #{c.id}
                      </span>
                      <h3 className="text-sm font-semibold tracking-tight text-foreground">{c.title}</h3>
                      {c.importance === "core" && (
                        <span className="whitespace-nowrap rounded-full bg-primary/10 px-2 py-0.5 text-[10.5px] font-medium text-primary">
                          Trọng tâm
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground sm:text-[13px]">{c.takeaway}</p>
                  </div>

                  <button
                    type="button"
                    data-testid="citation"
                    onClick={() => openSource(c.source)}
                    title={`${c.source.label}: ${c.source.snippet}`}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-primary/25 bg-primary/10 px-2 py-1 font-mono text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
                  >
                    <BookOpen className="size-3" aria-hidden />
                    {shortCiteLabel(c.source.label, c.source.unitStart)}
                  </button>
                </div>

                {/* Self-check prompt + Mastery buttons */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : c.id)}
                    className="inline-flex min-h-7 items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                    Câu hỏi tự kiểm tra
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={updatingId === c.id}
                      data-testid={`concept-weak-${c.id}`}
                      onClick={() => void toggleStatus(c, c.status === "weak" ? "untested" : "weak")}
                      className={cn(
                        "inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                        c.status === "weak"
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                          : "border-border/70 bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <AlertCircle className="size-3" aria-hidden /> Cần ôn lại
                    </button>
                    <button
                      type="button"
                      disabled={updatingId === c.id}
                      data-testid={`concept-mastered-${c.id}`}
                      onClick={() => void toggleStatus(c, c.status === "mastered" ? "untested" : "mastered")}
                      className={cn(
                        "inline-flex items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                        c.status === "mastered"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-border/70 bg-background text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {c.status === "mastered" ? (
                        <CheckCircle2 className="size-3" aria-hidden />
                      ) : (
                        <CircleDashed className="size-3" aria-hidden />
                      )}
                      Đã nắm
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 space-y-3 rounded-xl border border-border/70 bg-muted/40 p-3.5 text-xs">
                    <p className="text-foreground">
                      <span className="font-semibold text-primary">Tự kiểm tra (Feynman 2.0): </span>
                      {c.selfCheckQuestion}
                    </p>
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        data-testid={`feynman-input-${c.id}`}
                        value={feynmanDrafts[c.id] ?? ""}
                        onChange={(e) =>
                          setFeynmanDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        placeholder="Thử giảng lại khái niệm này bằng 1–3 câu theo cách hiểu của bạn…"
                        className="w-full resize-none rounded-lg border border-border/80 bg-background px-3 py-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          AI đối chiếu với tài liệu gốc để bắt lỗ hổng kiến thức &amp; tự cập nhật trạng thái nắm vững.
                        </span>
                        <Button
                          type="button"
                          size="xs"
                          data-testid={`feynman-submit-${c.id}`}
                          disabled={gradingId === c.id}
                          onClick={() => void submitFeynman(c)}
                          className="shrink-0 gap-1"
                        >
                          {gradingId === c.id ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Sparkles className="size-3" />
                          )}
                          Chấm độ hiểu bài
                        </Button>
                      </div>
                    </div>

                    {c.lastFeynman && (
                      <div
                        data-testid={`feynman-result-${c.id}`}
                        className="space-y-2 rounded-xl border border-primary/20 bg-card p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">Kết quả Feynman 2.0</span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold",
                              c.lastFeynman.score >= 75
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : c.lastFeynman.score >= 55
                                  ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                                  : "bg-rose-500/15 text-rose-700 dark:text-rose-300",
                            )}
                          >
                            {c.lastFeynman.score}/100
                          </span>
                        </div>
                        <p className="text-foreground/90">{c.lastFeynman.feedback}</p>
                        {c.lastFeynman.strengths.length > 0 && (
                          <ul className="space-y-0.5 text-emerald-700 dark:text-emerald-300">
                            {c.lastFeynman.strengths.map((s, idx) => (
                              <li key={idx}>✓ {s}</li>
                            ))}
                          </ul>
                        )}
                        {c.lastFeynman.missingGaps.length > 0 && (
                          <ul className="space-y-0.5 text-amber-800 dark:text-amber-300">
                            {c.lastFeynman.missingGaps.map((g, idx) => (
                              <li key={idx}>• Lỗ hổng: {g}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
      </div>
    </div>
  );
}

