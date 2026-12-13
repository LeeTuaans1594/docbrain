"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BookOpen, Loader2, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { setWorkspaceManualSplit } from "@/features/study/workspace-state";
import { useIsSplitView } from "@/features/study/workspace-shell";
import { generateGlossaryAction } from "../actions";
import { filterGlossaryTerms, type GlossaryArtifact } from "../schema";

/** F09: Bilingual glossary with instant search and responsive 2-column dictionary grid in full-width mode. */
export function GlossaryPanel({ initialArtifact }: { initialArtifact?: GlossaryArtifact }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { isSplit } = useIsSplitView();
  const [artifact, setArtifact] = useState<GlossaryArtifact | null>(initialArtifact ?? null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(!initialArtifact);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      const res = await generateGlossaryAction({ documentId: id, force });
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setArtifact(res.artifact);
    },
    [id],
  );

  useEffect(() => {
    if (initialArtifact) return;
    let active = true;
    void generateGlossaryAction({ documentId: id, force: false }).then((res) => {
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

  const allTerms = artifact?.terms ?? [];
  const filtered = filterGlossaryTerms(allTerms, query);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5" data-testid="glossary-panel">
      <div className="flex items-center gap-2 border-b pb-2.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm thuật ngữ tiếng Việt hoặc tiếng Anh…"
            aria-label="Tìm thuật ngữ"
            data-testid="glossary-search"
            className="h-8 w-full rounded-lg border bg-background pr-3 pl-8 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          data-testid="glossary-regenerate"
          disabled={loading}
          onClick={() => void load(true)}
          title="Yêu cầu AI trích xuất lại bảng thuật ngữ"
        >
          <RefreshCw className={cn("size-3", loading && "animate-spin")} /> Tạo lại
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="space-y-3 py-2" data-testid="glossary-loading">
            <div className={cn("grid gap-3", isSplit ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2")}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-24 animate-pulse rounded-2xl border border-border/60 bg-muted/45" />
              ))}
            </div>
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang trích xuất từ điển thuật ngữ song ngữ…
            </p>
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="text-sm text-destructive" data-testid="glossary-error">
            {error}
          </p>
        )}
        {!loading && !error && artifact && (
          <>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="glossary-count">
              <BookOpen className="size-3.5 text-primary" aria-hidden />
              Hiển thị <span className="font-mono font-medium text-foreground">{filtered.length}/{allTerms.length}</span> thuật ngữ
            </p>
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Không tìm thấy thuật ngữ nào khớp với &ldquo;{query}&rdquo;.
              </p>
            ) : (
              <ul
                className={cn(
                  "grid gap-3",
                  isSplit ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2",
                )}
                data-testid="glossary-list"
              >
                {filtered.map((t, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl border bg-background/70 p-4 text-sm transition-colors hover:border-primary/30"
                    data-testid="glossary-item"
                  >
                    <div className="mb-1.5 flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-[15px] font-semibold leading-snug text-foreground">{t.term}</h4>
                        <span className="mt-1 inline-block rounded border bg-muted/70 px-2 py-0.5 font-mono text-[11px] font-medium text-primary">
                          {t.translation}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSource(t.source)}
                        data-testid="citation"
                        className="shrink-0 whitespace-nowrap rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                        title={`${t.source.label} — ${t.source.snippet} (Bấm để mở trang gốc đối chiếu)`}
                      >
                        {shortCiteLabel(t.source.label, t.source.unitStart)}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">{t.definition}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
