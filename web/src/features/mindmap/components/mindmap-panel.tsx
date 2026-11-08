"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, GitBranch, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Source } from "@/features/chat/citations";
import { generateMindmapAction } from "../actions";
import type { MindmapArtifact } from "../schema";

/** F10: Interactive hierarchical mind map where clicking any node jumps to the cited page. */
export function MindmapPanel() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [artifact, setArtifact] = useState<MindmapArtifact | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      setLoading(true);
      setError(null);
      const res = await generateMindmapAction({ documentId: id, force });
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setArtifact(res.artifact);
      setCollapsed({});
    },
    [id],
  );

  useEffect(() => {
    let active = true;
    void generateMindmapAction({ documentId: id, force: false }).then((res) => {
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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="mindmap-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <GitBranch className="size-3.5 text-primary" aria-hidden />
          Bấm vào nhánh hoặc nút bất kỳ để nhảy tới trang gốc
        </span>
        <Button
          type="button"
          variant="outline"
          size="xs"
          data-testid="mindmap-regenerate"
          disabled={loading}
          onClick={() => void load(true)}
          title="Yêu cầu AI vẽ lại sơ đồ tư duy"
        >
          <RefreshCw className={cn("size-3", loading && "animate-spin")} /> Tạo lại
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" data-testid="mindmap-loading">
            <Loader2 className="size-4 animate-spin" /> Đang dựng sơ đồ tư duy từ cấu trúc tài liệu…
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="text-sm text-red-700" data-testid="mindmap-error">
            {error}
          </p>
        )}
        {!loading && !error && artifact && (
          <div className="space-y-3" data-testid="mindmap-tree">
            <div
              className="rounded-xl border-2 border-primary bg-primary/10 px-4 py-2.5 text-center text-sm font-bold text-primary shadow-xs"
              data-testid="mindmap-root"
            >
              {artifact.rootTitle}
            </div>

            <div className="relative space-y-3 pl-4 before:absolute before:top-0 before:bottom-3 before:left-1.5 before:w-0.5 before:bg-primary/25">
              {artifact.branches.map((branch) => {
                const isClosed = Boolean(collapsed[branch.id]);
                return (
                  <div key={branch.id} className="relative space-y-2" data-testid="mindmap-branch">
                    <span
                      aria-hidden
                      className="absolute top-4 -left-2.5 h-0.5 w-2.5 bg-primary/25"
                    />
                    <div className="rounded-lg border bg-background p-2.5 shadow-2xs">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsed((prev) => ({ ...prev, [branch.id]: !prev[branch.id] }))
                          }
                          data-testid="mindmap-toggle"
                          className="inline-flex items-center gap-1 text-left text-xs font-semibold text-foreground hover:text-primary"
                        >
                          {isClosed ? (
                            <ChevronRight className="size-3.5 shrink-0 text-primary" />
                          ) : (
                            <ChevronDown className="size-3.5 shrink-0 text-primary" />
                          )}
                          {branch.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => openSource(branch.source)}
                          data-testid="mindmap-node"
                          className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                          title={`Nhảy tới ${branch.source.label}: ${branch.source.snippet}`}
                        >
                          {branch.source.label}
                        </button>
                      </div>
                      <p className="mt-1 pl-4 text-xs text-muted-foreground">{branch.summary}</p>
                    </div>

                    {!isClosed && branch.children.length > 0 && (
                      <ul className="relative space-y-1.5 pl-5 before:absolute before:top-0 before:bottom-2 before:left-2 before:w-px before:bg-border">
                        {branch.children.map((leaf) => (
                          <li key={leaf.id} className="relative">
                            <span
                              aria-hidden
                              className="absolute top-3 -left-3 h-px w-3 bg-border"
                            />
                            <button
                              type="button"
                              onClick={() => openSource(leaf.source)}
                              data-testid="mindmap-node"
                              className="flex w-full items-center justify-between gap-2 rounded-md border bg-muted/40 px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary/40 hover:bg-primary/5"
                              title={`Nhảy tới ${leaf.source.label}: ${leaf.source.snippet}`}
                            >
                              <span>{leaf.label}</span>
                              <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                {leaf.source.label}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

