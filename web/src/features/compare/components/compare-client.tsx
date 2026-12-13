"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen, Check, Columns3, FileText, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn, formatDocKind } from "@/lib/utils";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import type { DocumentClassification } from "@/features/classification/classifier";
import type { DocumentRecord } from "@/features/documents/types";
import { compareDocumentsAction } from "../actions";
import type { ComparisonMatrix } from "../schema";

export function CompareClient({
  readyDocs,
}: {
  readyDocs: { doc: DocumentRecord; classification: DocumentClassification }[];
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(
    readyDocs.slice(0, 2).map((x) => x.doc.id),
  );
  const [focus, setFocus] = useState("");
  const [loading, setLoading] = useState(false);
  const [matrix, setMatrix] = useState<ComparisonMatrix | null>(null);

  function toggleDoc(docId: string) {
    setSelectedIds((prev) => {
      if (prev.includes(docId)) return prev.filter((id) => id !== docId);
      if (prev.length >= 4) {
        toast.warning("Tối đa 4 tài liệu mỗi lần so sánh.");
        return prev;
      }
      return [...prev, docId];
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
    } else {
      toast.error(res.error);
    }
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
      <div className="space-y-4 rounded-2xl border border-border/75 bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">
            1. Chọn 2–4 tài liệu muốn đối chiếu ({selectedIds.length} đã chọn)
          </p>
          <span className="text-xs text-muted-foreground">Gợi ý: chọn các bài cùng lĩnh vực để so sánh sâu nhất</span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {readyDocs.map(({ doc, classification }) => {
            const active = selectedIds.includes(doc.id);
            const fmt = formatDocKind(doc);
            return (
              <button
                key={doc.id}
                type="button"
                data-testid={`compare-pick-${doc.id}`}
                onClick={() => toggleDoc(doc.id)}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors",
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
                  <p className="truncate text-xs font-semibold text-foreground">{doc.title}</p>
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
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Trọng tâm so sánh (tuỳ chọn, vd: Kiến trúc, ưu nhược điểm, phạm vi ứng dụng…)"
            className="min-w-[240px] flex-1 rounded-xl border border-border/80 bg-background px-3.5 py-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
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
        <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-5">
          <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-44 w-full animate-pulse rounded-xl bg-muted/60" />
        </div>
      )}

      {/* Comparison Matrix Table */}
      {!loading && matrix && (
        <div className="space-y-4 rounded-2xl border border-border/75 bg-card p-5" data-testid="compare-matrix">
          <div className="space-y-1">
            <h2 className="text-base font-semibold tracking-tight text-foreground">Tổng quan đối chiếu</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{matrix.summary}</p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border/70">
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

