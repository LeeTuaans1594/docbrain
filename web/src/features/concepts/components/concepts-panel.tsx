"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Lightbulb,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import {
  setWorkspaceManualSplit,
  setWorkspaceTab,
  useWorkspaceState,
} from "@/features/study/workspace-state";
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
  const isUpToDateInitial = Boolean(initialArtifact && initialArtifact.version === 2);
  const [artifact, setArtifact] = useState<ConceptsArtifact | null>(initialArtifact ?? null);
  const [cached, setCached] = useState(Boolean(initialArtifact));
  const [loading, setLoading] = useState(!initialArtifact);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const { conceptsRev } = useWorkspaceState();
  const [feynmanDrafts, setFeynmanDrafts] = useState<Record<number, string>>({});
  const [gradingId, setGradingId] = useState<number | null>(null);

  useEffect(() => {
    if (conceptsRev === 0) return;
    let active = true;
    void loadConceptsAction({ documentId: id, force: false }).then((res) => {
      if (active && res.ok) setArtifact(res.artifact);
    });
    return () => {
      active = false;
    };
  }, [conceptsRev, id]);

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
    if (isUpToDateInitial) return;
    let active = true;
    void loadConceptsAction({ documentId: id, force: false }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setArtifact(res.artifact);
        setCached(res.cached);
      } else if (!initialArtifact) {
        setError(res.error);
      }
    });
    return () => {
      active = false;
    };
  }, [id, initialArtifact, isUpToDateInitial]);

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
      {/* Top Mastery & Coverage Summary Bar */}
      <div className="rounded-2xl border border-border/75 bg-muted/40 p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-2 text-xs">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium leading-relaxed text-foreground">
                  {artifact?.summaryLine ?? "Cẩm nang kiến thức trọng tâm & quy tắc cốt lõi trích xuất từ toàn bộ tài liệu"}
                </span>
                {artifact?.coverageStats && (
                  <span
                    data-testid="concepts-coverage-badge"
                    title="Độ phủ tài liệu cho biết mức độ trích xuất đủ ý từ đề cương — khác với mức độ bạn đã tự nhớ và giải thích đúng."
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
                  >
                    <ShieldCheck className="size-3" aria-hidden />
                    Độ phủ tài liệu: {artifact.coverageStats.coveredCount}/{artifact.coverageStats.totalCount} câu ({artifact.coverageStats.percentage}%)
                  </span>
                )}
                {cached && (
                  <span className="inline-block whitespace-nowrap rounded-full border border-border bg-card px-2 py-0.5 text-[10.5px] text-muted-foreground">
                    Đã lưu
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setWorkspaceTab("quiz")}
            >
              {artifact?.archetype === "exam_questions" ? "Sang Giải & Luyện đề" : "Luyện Quiz ngay"}
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={loading}
              onClick={() => void load(true)}
              title="Tổng hợp lại danh sách kiến thức trọng tâm"
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Tạo lại
            </Button>
          </div>
        </div>

        {artifact && stats.total > 0 && (
          <div className="mt-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-foreground" data-testid="concepts-mastery-summary">
                Đã tự kiểm chứng nắm vững:{" "}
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
                      "inline-flex min-h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] font-medium transition-colors",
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
              <div key={n} className="h-28 animate-pulse rounded-2xl border border-border/60 bg-muted/40" />
            ))}
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang hệ thống hóa kiến thức trọng tâm bao phủ toàn bộ tài liệu…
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
            Không có chuyên đề nào trong bộ lọc này.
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
                    ? "border-emerald-500/35 bg-emerald-500/[0.04]"
                    : c.status === "weak"
                      ? "border-amber-500/40 bg-amber-500/[0.05]"
                      : "border-border/80",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                        #{c.id}
                      </span>
                      {c.section && (
                        <span className="whitespace-nowrap rounded-md border border-border bg-muted/65 px-2 py-0.5 text-[10.5px] font-semibold text-foreground">
                          {c.section}
                        </span>
                      )}
                      <h3 className="text-sm font-semibold tracking-tight text-foreground">{c.title}</h3>
                      {c.importance === "core" && (
                        <span className="whitespace-nowrap rounded-full bg-primary/12 px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                          Trọng tâm
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-medium leading-relaxed text-foreground/90 sm:text-[13px]">
                      {c.takeaway}
                    </p>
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

                {/* Detailed study bullets (rules, ages, numbers, distinctions, steps, formulas, essay outlines) */}
                {c.detailBullets && c.detailBullets.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5 rounded-xl bg-muted/45 px-3.5 py-2.5 text-xs leading-relaxed text-foreground sm:text-[12.8px]">
                    {c.detailBullets.map((bullet, bIdx) => (
                      <li key={bIdx} className="flex items-start gap-2">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {c.coveredQuestions && c.coveredQuestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                    <span className="font-semibold text-foreground/80">Áp dụng giải:</span>
                    {c.coveredQuestions.slice(0, 8).map((qLabel) => (
                      <button
                        key={qLabel}
                        type="button"
                        onClick={() => setWorkspaceTab("quiz")}
                        title={`Mở tab Giải & Luyện đề để xem ${qLabel}`}
                        className="rounded-md border border-border/80 bg-background px-1.5 py-0.5 font-mono text-[10.5px] text-foreground/85 transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary"
                      >
                        {qLabel}
                      </button>
                    ))}
                    {c.coveredQuestions.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setWorkspaceTab("quiz")}
                        className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-primary hover:underline"
                      >
                        +{c.coveredQuestions.length - 8} câu
                      </button>
                    )}
                  </div>
                )}

                {/* Self-check prompt + Mastery buttons */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : c.id)}
                    className="inline-flex min-h-7 items-center gap-1 rounded-lg px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {isExpanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                    Tự kiểm tra &amp; Giảng lại (Feynman)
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
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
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
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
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
                      <span className="font-semibold text-primary">Câu hỏi tự kiểm tra: </span>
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
                        placeholder="Thử tự trả lời hoặc giảng lại ý này bằng 1–3 câu mà không nhìn tài liệu…"
                        className="w-full resize-none rounded-lg border border-border/80 bg-background px-3 py-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          AI đối chiếu với kiến thức chuẩn để chỉ ra điểm đúng &amp; lỗ hổng còn thiếu.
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
                          <span className="font-semibold text-foreground">
                            {c.lastFeynman.feedback.includes("0-Token")
                              ? "Độ phủ thuật ngữ/ý (0-Token)"
                              : "Kết quả đánh giá"}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold",
                              c.lastFeynman.score >= 75
                                ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                                : c.lastFeynman.score >= 55
                                  ? "bg-amber-500/15 text-amber-900 dark:text-amber-200"
                                  : "bg-rose-500/15 text-rose-800 dark:text-rose-300",
                            )}
                          >
                            {c.lastFeynman.score}/100
                          </span>
                        </div>
                        <p className="text-foreground/90">{c.lastFeynman.feedback}</p>
                        {c.lastFeynman.strengths.length > 0 && (
                          <ul className="space-y-0.5 text-emerald-800 dark:text-emerald-300">
                            {c.lastFeynman.strengths.map((s, idx) => (
                              <li key={idx}>✓ {s}</li>
                            ))}
                          </ul>
                        )}
                        {c.lastFeynman.missingGaps.length > 0 && (
                          <ul className="space-y-0.5 text-amber-900 dark:text-amber-300">
                            {c.lastFeynman.missingGaps.map((g, idx) => (
                              <li key={idx}>• Cần bổ sung: {g}</li>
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

        {/* Compact Inline Key Terms (shown ONLY for English / STEM documents — replaces standalone Glossary tab) */}
        {!loading && !error && artifact?.keyTerms && artifact.keyTerms.length > 0 && (
          <section
            data-testid="inline-key-terms"
            className="space-y-2.5 rounded-2xl border border-border/80 bg-muted/35 p-4"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <BookMarked className="size-4 text-primary" aria-hidden />
              <span>Thuật ngữ chuyên ngành cần lưu ý ({artifact.keyTerms.length})</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {artifact.keyTerms.map((kt, idx) => (
                <div key={idx} className="rounded-xl border border-border/70 bg-card p-3 text-xs">
                  <div className="font-semibold text-foreground">
                    {kt.term}
                    {kt.translation ? (
                      <span className="ml-1.5 font-normal text-muted-foreground">({kt.translation})</span>
                    ) : null}
                  </div>
                  <p className="mt-1 leading-relaxed text-muted-foreground">{kt.definition}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
