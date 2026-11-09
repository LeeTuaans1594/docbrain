"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { FileText, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { NliBadge } from "@/features/verification/components/nli-badge";
import { generateSummaryAction } from "../actions";
import { SUMMARY_LEVEL_LABELS, type SummaryArtifact, type SummaryLevel } from "../schema";

const LEVELS: SummaryLevel[] = ["brief", "section", "detailed"];

/** F04: 3-level grounded summary with clickable page citations and per-level caching. */
export function SummaryPanel() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [level, setLevel] = useState<SummaryLevel>("brief");
  const [data, setData] = useState<{ artifact: SummaryArtifact; cached: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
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
  }, [id]);

  const openSource = (s: Source) =>
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="summary-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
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
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                level === lv ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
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

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" data-testid="summary-loading">
            <Loader2 className="size-4 animate-spin" /> Đang tạo bản tóm tắt ({SUMMARY_LEVEL_LABELS[level].title})…
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="text-sm text-red-700" data-testid="summary-error">
            {error}
          </p>
        )}
        {!loading && !error && data && (
          <div className="space-y-3 text-sm leading-6" data-testid="summary-content">
            <div className="rounded-lg border bg-primary/5 p-3">
              <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-medium text-primary">
                  <FileText className="size-3.5" aria-hidden /> Tổng quan
                </span>
                <span data-testid="summary-cache-badge">{data.cached ? "Đã lưu cache" : "Vừa tạo mới"}</span>
              </div>
              <p data-testid="summary-overview">{data.artifact.overview}</p>
            </div>
            <ul className="space-y-2.5" data-testid="summary-bullets">
              {data.artifact.bullets.map((b, i) => (
                <li key={i} className="rounded-lg border bg-background p-3">
                  <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                    <span className="min-w-0 flex-1 font-semibold">{b.heading}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {b.verdict && <NliBadge verdict={b.verdict} />}
                      <button
                        type="button"
                        onClick={() => openSource(b.source)}
                        data-testid="citation"
                        className="shrink-0 whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/20"
                        title={`${b.source.label} — ${b.source.snippet}`}
                      >
                        {shortCiteLabel(b.source.label, b.source.unitStart)}
                      </button>
                    </div>
                  </div>
                  <p className="text-muted-foreground">{b.body}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
