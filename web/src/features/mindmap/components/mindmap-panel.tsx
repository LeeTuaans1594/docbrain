"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, ChevronsDownUp, GitBranch, Loader2, MessageCircleQuestion, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { askInChat, setWorkspaceManualSplit } from "@/features/study/workspace-state";
import { generateMindmapAction } from "../actions";
import type { MindmapArtifact, MindmapBranch } from "../schema";

const BRANCH_ACCENTS = [
  "border-l-indigo-500 bg-indigo-500/[0.03]",
  "border-l-emerald-500 bg-emerald-500/[0.03]",
  "border-l-amber-500 bg-amber-500/[0.03]",
  "border-l-violet-500 bg-violet-500/[0.03]",
  "border-l-sky-500 bg-sky-500/[0.03]",
  "border-l-rose-500 bg-rose-500/[0.03]",
];

/** F10: Actionable hierarchical mind map: click any node to jump to source, expand/collapse all, or 1-tap test branch mastery in Chat. */
export function MindmapPanel({ initialArtifact }: { initialArtifact?: MindmapArtifact }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [artifact, setArtifact] = useState<MindmapArtifact | null>(initialArtifact ?? null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(!initialArtifact);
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
    if (initialArtifact) return;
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
  }, [id, initialArtifact]);

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });
  };

  function toggleAllBranches() {
    if (!artifact) return;
    const allCollapsed = artifact.branches.every((b) => collapsed[b.id]);
    if (allCollapsed) {
      setCollapsed({});
    } else {
      const next: Record<string, boolean> = {};
      for (const b of artifact.branches) next[b.id] = true;
      setCollapsed(next);
    }
  }

  function drillBranchInChat(branch: MindmapBranch) {
    const isEn =
      !/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
        `${branch.title} ${branch.summary}`,
      ) && /[a-z]{4,}/i.test(branch.title);
    const prompt = isEn
      ? `Break down the key takeaways and ask me 1 quick self-check question about "${branch.title}" (${shortCiteLabel(branch.source.label, branch.source.unitStart)}).`
      : `Phân tích sâu các ý dễ ra thi nhất và đặt cho mình 1 câu hỏi tự kiểm tra ngắn về nhánh "${branch.title}" (${shortCiteLabel(branch.source.label, branch.source.unitStart)}).`;
    askInChat(prompt);
  }

  const allCollapsed = Boolean(artifact && artifact.branches.length > 0 && artifact.branches.every((b) => collapsed[b.id]));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5" data-testid="mindmap-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <GitBranch className="size-3.5 text-primary" aria-hidden />
          Bấm chỉ mục để mở trang gốc hoặc bấm &ldquo;Hỏi &amp; Ôn nhánh&rdquo; để tự kiểm tra
        </span>
        <div className="flex items-center gap-1.5">
          {artifact && artifact.branches.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              data-testid="mindmap-toggle-all"
              onClick={toggleAllBranches}
            >
              <ChevronsDownUp className="size-3" /> {allCollapsed ? "Mở rộng tất cả" : "Thu gọn tất cả"}
            </Button>
          )}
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
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="space-y-3 py-2" data-testid="mindmap-loading">
            <div className="h-12 w-full animate-pulse rounded-2xl bg-primary/10" />
            <div className="grid gap-3 pl-4 sm:grid-cols-2">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-28 animate-pulse rounded-2xl border border-border/60 bg-muted/40" />
              ))}
            </div>
            <p className="flex items-center justify-center gap-2 pt-1 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang dựng sơ đồ tư duy từ cấu trúc tài liệu…
            </p>
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="text-sm text-destructive" data-testid="mindmap-error">
            {error}
          </p>
        )}
        {!loading && !error && artifact && (
          <div className="space-y-4" data-testid="mindmap-tree">
            <div
              className="rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/10 via-primary/5 to-violet-500/10 px-5 py-3.5 text-center text-base font-bold tracking-tight text-foreground sm:text-lg"
              data-testid="mindmap-root"
            >
              {artifact.rootTitle}
            </div>

            <div className="grid gap-3.5 lg:grid-cols-2">
              {artifact.branches.map((branch, bIdx) => {
                const isClosed = Boolean(collapsed[branch.id]);
                const accent = BRANCH_ACCENTS[bIdx % BRANCH_ACCENTS.length];
                return (
                  <div key={branch.id} className="space-y-2" data-testid="mindmap-branch">
                    <div
                      className={cn(
                        "rounded-2xl border border-border/75 border-l-4 p-4 transition-colors hover:border-primary/35",
                        accent,
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsed((prev) => ({ ...prev, [branch.id]: !prev[branch.id] }))
                          }
                          data-testid="mindmap-toggle"
                          className="inline-flex min-w-0 flex-1 items-start gap-1.5 text-left text-sm font-semibold tracking-tight text-foreground hover:text-primary"
                        >
                          {isClosed ? (
                            <ChevronRight className="mt-0.5 size-4 shrink-0 text-primary" />
                          ) : (
                            <ChevronDown className="mt-0.5 size-4 shrink-0 text-primary" />
                          )}
                          <span className="min-w-0 flex-1 leading-snug">{branch.title}</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => drillBranchInChat(branch)}
                            data-testid="mindmap-drill-btn"
                            title="Nhờ AI phân tích sâu & đặt câu hỏi tự kiểm tra nhánh này"
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            <MessageCircleQuestion className="size-3" aria-hidden />
                            <span className="hidden sm:inline">Hỏi &amp; Ôn</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openSource(branch.source)}
                            data-testid="mindmap-node"
                            className="shrink-0 whitespace-nowrap rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
                            title={`${branch.source.label} — ${branch.source.snippet}`}
                          >
                            {shortCiteLabel(branch.source.label, branch.source.unitStart)}
                          </button>
                        </div>
                      </div>
                      <p className="mt-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">{branch.summary}</p>

                      {!isClosed && branch.children.length > 0 && (
                        <ul className="mt-3 space-y-1.5 border-t border-border/50 pt-2.5 pl-3">
                          {branch.children.map((leaf) => (
                            <li key={leaf.id}>
                              <button
                                type="button"
                                onClick={() => openSource(leaf.source)}
                                data-testid="mindmap-leaf"
                                title={`${leaf.source.label} — ${leaf.source.snippet}`}
                                className="flex w-full items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/90 px-3 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-primary/5"
                              >
                                <span className="min-w-0 flex-1 font-medium leading-snug text-foreground">
                                  {leaf.label}
                                </span>
                                <span className="shrink-0 whitespace-nowrap rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-primary">
                                  {shortCiteLabel(leaf.source.label, leaf.source.unitStart)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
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
