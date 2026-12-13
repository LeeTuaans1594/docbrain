"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { FileText, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { setWorkspaceManualSplit } from "@/features/study/workspace-state";
import { useIsSplitView } from "@/features/study/workspace-shell";
import { generateSummaryAction } from "../actions";
import { SUMMARY_LEVEL_LABELS, type SummaryArtifact, type SummaryLevel } from "../schema";

const LEVELS: SummaryLevel[] = ["brief", "section", "detailed"];

/** F04: 3-level grounded summary with dedicated provenance rail and responsive 2-column grid in full-width mode. */
export function SummaryPanel({ initialBrief }: { initialBrief?: SummaryArtifact }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { isSplit } = useIsSplitView();
  const [level, setLevel] = useState<SummaryLevel>("brief");
  const [data, setData] = useState<{ artifact: SummaryArtifact; cached: boolean } | null>(
    initialBrief ? { artifact: initialBrief, cached: true } : null,
  );
  const [loading, setLoading] = useState(!initialBrief);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (lv: SummaryLevel, force = false) => {
      setLoading(true);
      setError(null);
      const res = await generateSummaryAction({ documentId: id, level: lv, force });
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setData({ artifact: res.artifact, cached: res.cached });
    },
    [id],
  );

  useEffect(() => {
    if (initialBrief) return;
    let active = true;
    void generateSummaryAction({ documentId: id, level: "brief", force: false }).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) setError(res.error);
      else setData({ artifact: res.artifact, cached: res.cached });
    });
    return () => {
      active = false;
    };
  }, [id, initialBrief]);

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5" data-testid="summary-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <div className="inline-flex rounded-lg border bg-muted/50 p-0.5" role="group" aria-label="Cấp độ tóm tắt">
          {LEVELS.map((lv) => (
            <button
              key={lv}
              type="button"
              data-testid={`summary-level-${lv}`}
              onClick={() => {
                setLevel(lv);
                void load(lv, false);
              }}
              disabled={loading}
              className={cn(
                "inline-flex min-h-7 items-center whitespace-nowrap rounded-md px-3 text-xs font-medium transition-colors",
                level === lv
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
              title={SUMMARY_LEVEL_LABELS[lv].subtitle}
            >
              {SUMMARY_LEVEL_LABELS[lv].title}
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          data-testid="summary-regenerate"
          disabled={loading}
          onClick={() => void load(level, true)}
          title="Gọi AI tạo lại bản tóm tắt mới"
        >
          <RefreshCw className={cn("size-3", loading && "animate-spin")} /> Tạo lại
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="space-y-3.5 py-2" data-testid="summary-loading">
            <div className="h-24 animate-pulse rounded-2xl border border-primary/20 bg-primary/8" />
            <div className={cn("grid gap-3", isSplit ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2")}>
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-28 animate-pulse rounded-2xl border border-border/60 bg-muted/45" />
              ))}
            </div>
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang tạo bản tóm tắt ({SUMMARY_LEVEL_LABELS[level].title})…
            </p>
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="text-sm text-destructive" data-testid="summary-error">
            {error}
          </p>
        )}
        {!loading && !error && data && (
          <div className="space-y-3.5 text-sm leading-6" data-testid="summary-content">
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                  <FileText className="size-3.5" aria-hidden /> Tổng quan tài liệu
                </span>
                <span
                  className="rounded-full border bg-background px-2 py-0.5 font-mono text-[11px]"
                  data-testid="summary-cache-badge"
                >
                  {data.cached ? "Đã lưu cache" : "Vừa tạo mới"}
                </span>
              </div>
              <p className="leading-relaxed text-foreground/95" data-testid="summary-overview">
                {data.artifact.overview}
              </p>
            </div>

            <ul
              className={cn(
                "grid gap-3",
                isSplit ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2",
              )}
              data-testid="summary-bullets"
            >
              {data.artifact.bullets.map((b, i) => (
                <li
                  key={i}
                  className="flex flex-col justify-between rounded-xl border bg-background/70 p-4 transition-colors hover:border-primary/30"
                >
                  <div>
                    <div className="mb-1.5 flex items-start justify-between gap-2.5">
                      <h4 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-foreground">
                        {b.heading}
                      </h4>
                      <button
                        type="button"
                        onClick={() => openSource(b.source)}
                        data-testid="citation"
                        className="shrink-0 whitespace-nowrap rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                        title={`${b.source.label} — ${b.source.snippet} (Bấm để mở trang gốc đối chiếu)`}
                      >
                        {shortCiteLabel(b.source.label, b.source.unitStart)}
                      </button>
                    </div>

                    <p className="text-[13.5px] leading-relaxed text-muted-foreground">{b.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
