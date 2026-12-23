"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Check, Columns3, Copy, Download, FileText, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn, formatDocKind } from "@/lib/utils";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { resolveCategoryMeta, type DocumentClassification } from "@/features/classification/classifier";
import type { DocumentRecord } from "@/features/documents/types";
import { compareDocumentsAction } from "../actions";
import type { ComparisonMatrix } from "../schema";

const STORAGE_KEY = "docbrain_compare_state_v1";

function pickSmartDefaultPair(
  readyDocs: { doc: DocumentRecord; classification: DocumentClassification }[],
): string[] {
  const byCat = new Map<string, string[]>();
  for (const item of readyDocs) {
    const cat = item.classification.category;
    if (!cat || cat === "khac" || item.classification.isNoise) continue;
    const list = byCat.get(cat) ?? [];
    list.push(item.doc.id);
    byCat.set(cat, list);
    if (list.length >= 2) return list.slice(0, 2);
  }
  return readyDocs.slice(0, 2).map((x) => x.doc.id);
}

function matrixToMarkdown(matrix: ComparisonMatrix): string {
  const headers = ["Tiêu chí / Khái niệm", ...matrix.documents.map((d) => d.title.replace(/\|/g, "/"))];
  const sep = headers.map(() => "---");
  const lines: string[] = [
    `# 📊 BẢNG ĐỐI CHIẾU ĐA TÀI LIỆU — DOCBRAIN`,
    ``,
    `> ${matrix.summary}`,
    ``,
    `| ${headers.join(" | ")} |`,
    `| ${sep.join(" | ")} |`,
  ];
  for (const row of matrix.rows) {
    const cells = row.cells.map((c) => {
      const text = c.content.replace(/\r?\n/g, " ").replace(/\|/g, "/").trim();
      return c.unitIndex > 0 ? `${text} _(Mục/Trang ${c.unitIndex})_` : text;
    });
    lines.push(`| **${row.dimension.replace(/\|/g, "/")}** | ${cells.join(" | ")} |`);
  }
  return `${lines.join("\n")}\n`;
}

export function CompareClient({
  readyDocs,
}: {
  readyDocs: { doc: DocumentRecord; classification: DocumentClassification }[];
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => pickSmartDefaultPair(readyDocs));
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [focus, setFocus] = useState("");
  const [loading, setLoading] = useState(false);
  const [matrix, setMatrix] = useState<ComparisonMatrix | null>(null);

  // Restore last comparison matrix across citation clicks / Back navigation
  useEffect(() => {
    const validSet = new Set(readyDocs.map((x) => x.doc.id));
    queueMicrotask(() => {
      try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          selectedIds?: string[];
          focus?: string;
          matrix?: ComparisonMatrix | null;
        };
        const validSavedIds = (parsed.selectedIds ?? []).filter((id) => validSet.has(id));
        if (validSavedIds.length >= 2) setSelectedIds(validSavedIds.slice(0, 4));
        if (typeof parsed.focus === "string") setFocus(parsed.focus);
        if (parsed.matrix && parsed.matrix.documents.every((d) => validSet.has(d.id))) {
          setMatrix(parsed.matrix);
        }
      } catch {
        // Ignore malformed session cache
      }
    });
  }, [readyDocs]);

  const categories = useMemo(() => {
    const map = new Map<string, { id: string; label: string; icon: string; count: number }>();
    for (const item of readyDocs) {
      const meta = resolveCategoryMeta(item.classification);
      const prev = map.get(meta.id);
      if (prev) prev.count += 1;
      else map.set(meta.id, { id: meta.id, label: meta.shortLabel, icon: meta.icon, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.id === "khac") return 1;
      if (b.id === "khac") return -1;
      return b.count - a.count;
    });
  }, [readyDocs]);

  const visibleDocs = useMemo(() => {
    if (categoryFilter === "all") return readyDocs;
    return readyDocs.filter((x) => resolveCategoryMeta(x.classification).id === categoryFilter);
  }, [readyDocs, categoryFilter]);

  function persistSession(nextIds: string[], nextFocus: string, nextMatrix: ComparisonMatrix | null) {
    try {
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ selectedIds: nextIds, focus: nextFocus, matrix: nextMatrix }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  function toggleDoc(docId: string) {
    setSelectedIds((prev) => {
      let next: string[];
      if (prev.includes(docId)) {
        next = prev.filter((id) => id !== docId);
      } else if (prev.length >= 4) {
        toast.warning("Tối đa 4 tài liệu mỗi lần so sánh.");
        return prev;
      } else {
        next = [...prev, docId];
      }
      persistSession(next, focus, matrix);
      return next;
    });
  }

  async function runCompare() {
    if (selectedIds.length < 2) {
      toast.error("Hãy chọn ít nhất 2 tài liệu để so sánh.");
      return;
    }
    setLoading(true);
    const res = await compareDocumentsAction({ documentIds: selectedIds, focus: focus.trim() || undefined });
    setLoading(false);
    if (res.ok) {
      setMatrix(res.matrix);
      persistSession(selectedIds, focus, res.matrix);
    } else {
      toast.error(res.error);
    }
  }

  async function handleCopyMd() {
    if (!matrix) return;
    await navigator.clipboard.writeText(matrixToMarkdown(matrix));
    toast.success("Đã sao chép bảng đối chiếu dạng Markdown!");
  }

  function handleDownloadMd() {
    if (!matrix) return;
    const blob = new Blob([matrixToMarkdown(matrix)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `So-sanh-tai-lieu-docbrain.md`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Đã tải xuống bảng đối chiếu (.md)!");
  }

  if (readyDocs.length < 2) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
        <Columns3 className="mx-auto mb-3 size-9 text-primary/70" aria-hidden />
        <p className="font-medium text-foreground">Cần ít nhất 2 tài liệu sẵn sàng để so sánh song song.</p>
        <Button asChild size="sm" className="mt-4">
          <Link href="/app/documents">Tải thêm tài liệu</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="compare-client">
      {/* Selector Card */}
      <div className="min-w-0 space-y-4 overflow-hidden rounded-2xl border border-border/75 bg-card p-4 studio-card sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">
            1. Chọn 2–4 tài liệu muốn đối chiếu ({selectedIds.length} đã chọn)
          </p>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedIds([]);
                persistSession([], focus, matrix);
              }}
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Bỏ chọn tất cả
            </button>
          )}
        </div>

        {/* Domain Filter Pills */}
        {categories.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="compare-category-filters">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={cn(
                "inline-flex min-h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors",
                categoryFilter === "all"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border/80 bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              Tất cả ({readyDocs.length})
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryFilter(c.id)}
                className={cn(
                  "inline-flex min-h-7 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium transition-colors",
                  categoryFilter === c.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/80 bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                <span aria-hidden>{c.icon}</span>
                <span>{c.label}</span>
                <span className="font-mono text-[11px] opacity-80">({c.count})</span>
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleDocs.map(({ doc, classification }) => {
            const active = selectedIds.includes(doc.id);
            const fmt = formatDocKind(doc);
            return (
              <button
                key={doc.id}
                type="button"
                data-testid={`compare-pick-${doc.id}`}
                onClick={() => toggleDoc(doc.id)}
                className={cn(
                  "flex w-full min-w-0 max-w-full items-start gap-3 overflow-hidden rounded-xl border p-3 text-left transition-colors",
                  active
                    ? "border-primary bg-primary/[0.06] ring-1 ring-primary/20"
                    : "border-border/70 bg-background hover:border-primary/35",
                )}
              >
                <div
                  className={cn(
                    "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border text-xs",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-transparent",
                  )}
                >
                  <Check className="size-3.5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-xs font-semibold text-foreground" title={doc.title}>
                    {doc.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {fmt.ext} · {doc.unitCount} {fmt.unitWord}
                    </span>
                    <CategoryBadge classification={classification} compact />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-t border-border/60 pt-3.5">
          <input
            type="text"
            value={focus}
            onChange={(e) => {
              setFocus(e.target.value);
              persistSession(selectedIds, e.target.value, matrix);
            }}
            placeholder="Trọng tâm so sánh (tuỳ chọn, vd: Kiến trúc, công thức, điều khoản, phạm vi ứng dụng…)"
            className="min-w-0 w-full flex-1 rounded-xl border border-border/80 bg-background px-3.5 py-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-w-[240px] sm:text-sm"
          />
          <Button
            type="button"
            data-testid="compare-run-btn"
            disabled={loading || selectedIds.length < 2}
            onClick={() => void runCompare()}
            className="gap-2"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {loading ? "Đang đối chiếu…" : "Lập bảng so sánh AI"}
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-5 studio-card" aria-live="polite">
          <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-44 w-full animate-pulse rounded-xl bg-muted/60" />
        </div>
      )}

      {/* Comparison Matrix (Stacked Cards on Mobile 360px, Table on >= md) */}
      {!loading && matrix && (
        <div className="space-y-4 rounded-2xl border border-border/75 bg-card p-5 studio-card" data-testid="compare-matrix" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-serif text-lg font-semibold tracking-tight text-foreground">Tổng quan đối chiếu</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{matrix.summary}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="compare-copy-md"
                onClick={() => void handleCopyMd()}
              >
                <Copy className="size-3" /> Sao chép
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                data-testid="compare-download-md"
                onClick={handleDownloadMd}
              >
                <Download className="size-3" /> Tải .md
              </Button>
            </div>
          </div>

          {/* Mobile 360px Stacked View */}
          <div className="space-y-3 md:hidden" data-testid="compare-matrix-mobile">
            {matrix.rows.map((row, rIdx) => (
              <div key={rIdx} className="space-y-2.5 rounded-xl border border-border/70 bg-muted/15 p-3.5">
                <h3 className="text-xs font-semibold text-foreground">{row.dimension}</h3>
                <div className="space-y-2">
                  {row.cells.map((cell) => {
                    const docMeta = matrix.documents.find((d) => d.id === cell.documentId);
                    return (
                      <div key={cell.documentId} className="rounded-lg border border-border/60 bg-card p-2.5 text-xs">
                        <p className="mb-1 flex items-center gap-1 font-semibold text-foreground">
                          <FileText className="size-3 shrink-0 text-primary" aria-hidden />
                          <span className="truncate">{docMeta?.title ?? "Tài liệu"}</span>
                        </p>
                        <p className={cn("leading-relaxed text-foreground/90", cell.unitIndex === 0 && "italic text-muted-foreground")}>
                          {cell.content}
                        </p>
                        {cell.unitIndex > 0 && (
                          <Link
                            href={`/app/documents/${cell.documentId}?u=${cell.unitIndex}`}
                            className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-primary"
                          >
                            <BookOpen className="size-3" aria-hidden /> Mục/Trang {cell.unitIndex}
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-border/70 md:block">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border/70 bg-muted/40">
                  <th className="w-48 px-4 py-3 font-semibold text-foreground">Tiêu chí / Khái niệm</th>
                  {matrix.documents.map((d) => (
                    <th key={d.id} className="px-4 py-3 font-semibold text-foreground">
                      <Link
                        href={`/app/documents/${d.id}`}
                        className="inline-flex items-center gap-1.5 hover:text-primary hover:underline"
                      >
                        <FileText className="size-3.5 shrink-0 text-primary" aria-hidden />
                        <span className="line-clamp-2">{d.title}</span>
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {matrix.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="align-top transition-colors hover:bg-muted/20">
                    <td className="bg-muted/15 px-4 py-3.5 font-semibold text-foreground">{row.dimension}</td>
                    {row.cells.map((cell) => (
                      <td key={cell.documentId} className="px-4 py-3.5 leading-relaxed text-foreground/90">
                        <p className={cn(cell.unitIndex === 0 && "italic text-muted-foreground")}>{cell.content}</p>
                        {cell.unitIndex > 0 && (
                          <Link
                            href={`/app/documents/${cell.documentId}?u=${cell.unitIndex}`}
                            className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-primary hover:bg-primary/20"
                          >
                            <BookOpen className="size-3" aria-hidden /> Mục/Trang {cell.unitIndex}
                          </Link>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
