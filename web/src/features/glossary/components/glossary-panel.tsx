"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BookOpen, Loader2, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { generateGlossaryAction } from "../actions";
import { filterGlossaryTerms, type GlossaryArtifact } from "../schema";

/** F09: Bilingual glossary with instant search (diacritic-insensitive) and clickable page citations. */
export function GlossaryPanel() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [artifact, setArtifact] = useState<GlossaryArtifact | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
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
  }, [id]);

  const openSource = (s: Source) =>
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });

  const allTerms = artifact?.terms ?? [];
  const filtered = filterGlossaryTerms(allTerms, query);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="glossary-panel">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm thuật ngữ tiếng Việt hoặc tiếng Anh…"
            aria-label="Tìm thuật ngữ"
            data-testid="glossary-search"
            className="w-full rounded-md border bg-background py-1.5 pr-3 pl-8 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" data-testid="glossary-loading">
            <Loader2 className="size-4 animate-spin" /> Đang trích xuất từ điển thuật ngữ song ngữ…
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="text-sm text-red-700" data-testid="glossary-error">
            {error}
          </p>
        )}
        {!loading && !error && artifact && (
          <>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="glossary-count">
              <BookOpen className="size-3.5 text-primary" aria-hidden />
              Hiển thị {filtered.length}/{allTerms.length} thuật ngữ
            </p>
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Không tìm thấy thuật ngữ nào khớp với &ldquo;{query}&rdquo;.
              </p>
            ) : (
              <ul className="space-y-2" data-testid="glossary-list">
                {filtered.map((t, idx) => (
                  <li key={idx} className="rounded-lg border bg-background p-3 text-sm" data-testid="glossary-item">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-1.5">
                        <span className="font-semibold text-foreground">{t.term}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          {t.translation}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSource(t.source)}
                        data-testid="citation"
                        className="shrink-0 whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/20"
                        title={`${t.source.label} — ${t.source.snippet}`}
                      >
                        {shortCiteLabel(t.source.label, t.source.unitStart)}
                      </button>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">{t.definition}</p>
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

