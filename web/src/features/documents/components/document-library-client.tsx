"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileCode2, FileText, FileType2, Presentation, Search, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn, formatDocKind, formatFileSize } from "@/lib/utils";
import {
  resolveCategoryMeta,
  type DocumentClassification,
  type ResolvedCategoryMeta,
} from "@/features/classification/classifier";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import type { DocumentRecord } from "../types";
import { StatusBadge } from "./status-badge";
import { DeleteDocumentButton } from "./delete-document-button";

export interface LibraryItem {
  doc: DocumentRecord;
  classification: DocumentClassification;
}

function foldSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

export function DocumentLibraryClient({ items }: { items: LibraryItem[] }) {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("cat");

  // Dynamically derive the categories that actually exist across the user's uploaded documents
  const dynamicCategories = useMemo(() => {
    const map = new Map<string, { meta: ResolvedCategoryMeta; count: number }>();
    for (const item of items) {
      const meta = resolveCategoryMeta(item.classification);
      const prev = map.get(meta.id);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(meta.id, { meta, count: 1 });
      }
    }
    // Sort: non-khac categories by count descending, and `khac` always last
    return Array.from(map.values()).sort((a, b) => {
      if (a.meta.id === "khac") return 1;
      if (b.meta.id === "khac") return -1;
      return b.count - a.count || a.meta.shortLabel.localeCompare(b.meta.shortLabel);
    });
  }, [items]);

  const validInitial =
    initialCat && dynamicCategories.some((c) => c.meta.id === initialCat) ? initialCat : "all";

  const [selectedCat, setSelectedCat] = useState<string>(validInitial);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = foldSearch(query);
    return items.filter(({ doc, classification }) => {
      const meta = resolveCategoryMeta(classification);
      if (selectedCat !== "all" && meta.id !== selectedCat) return false;
      if (!q) return true;
      const haystack = foldSearch(
        `${doc.title} ${meta.label} ${meta.shortLabel} ${meta.searchAliases} ${classification?.reason ?? ""} ${(classification?.matchedTerms ?? []).join(" ")}`,
      );
      return haystack.includes(q);
    });
  }, [items, selectedCat, query]);

  return (
    <div className="space-y-3.5" data-testid="library-filter-container">
      {/* Search + Dynamic Domain Filter Bar (built purely from existing documents) */}
      <div className="space-y-2.5 rounded-2xl border border-border/75 bg-card p-3 studio-card">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            id="library-search-input"
            name="libraryQuery"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh theo tên bài hoặc lĩnh vực (vd: math, gym, giải tích, kinh tế, csdl…)"
            aria-label="Tìm kiếm tài liệu"
            data-testid="library-search"
            className="w-full rounded-lg border bg-background py-1.5 pl-9 pr-8 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Lọc theo lĩnh vực hiện có"
          data-testid="library-category-filters"
        >
          <button
            type="button"
            data-testid="filter-category-all"
            onClick={() => setSelectedCat("all")}
            className={cn(
              "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
              selectedCat === "all"
                ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span>Tất cả</span>
            <span className="font-mono text-[11px] opacity-85">({items.length})</span>
          </button>

          {dynamicCategories.map(({ meta, count }) => {
            const active = selectedCat === meta.id;
            return (
              <button
                key={meta.id}
                type="button"
                data-testid={`filter-category-${meta.id}`}
                onClick={() => setSelectedCat(active ? "all" : meta.id)}
                className={cn(
                  "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                    : "bg-background text-foreground/85 hover:bg-muted",
                )}
                title={meta.label}
              >
                <span aria-hidden>{meta.icon}</span>
                <span>{meta.shortLabel}</span>
                <span className="font-mono text-[11px] opacity-80">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filtered Document List */}
      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="space-y-2 py-8 text-center text-sm text-muted-foreground" data-testid="library-filter-empty">
            <p>Không có tài liệu nào khớp với bộ lọc hiện tại.</p>
            <button
              type="button"
              onClick={() => {
                setSelectedCat("all");
                setQuery("");
              }}
              data-testid="library-filter-reset"
              className="text-xs font-medium text-primary hover:underline"
            >
              Hiển thị lại tất cả ({items.length} tài liệu)
            </button>
          </CardContent>
        </Card>
      ) : (
        <ul
          className="divide-y divide-border/75 overflow-hidden rounded-2xl border border-border/75 bg-card studio-card"
          data-testid="library-list"
        >
          {filtered.map(({ doc: d, classification }) => {
            const meta = resolveCategoryMeta(classification);
            const fmt = formatDocKind(d);
            return (
              <li
                key={d.id}
                className="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-muted/35 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-xl border",
                      fmt.ext === "PDF"
                        ? "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                        : fmt.ext === "PPTX"
                          ? "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-400"
                          : fmt.ext === "MD" || fmt.ext === "TXT"
                            ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "border-primary/25 bg-primary/10 text-primary",
                    )}
                    aria-hidden
                  >
                    {fmt.ext === "PDF" ? (
                      <FileText className="size-5" />
                    ) : fmt.ext === "PPTX" ? (
                      <Presentation className="size-5" />
                    ) : fmt.ext === "MD" || fmt.ext === "TXT" ? (
                      <FileCode2 className="size-5" />
                    ) : (
                      <FileType2 className="size-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/app/documents/${d.id}`}
                      className="inline-flex min-h-7 max-w-full items-center truncate text-sm font-semibold text-foreground transition-colors hover:text-primary hover:underline"
                    >
                      <span className="truncate">{d.title}</span>
                    </Link>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      {`${fmt.ext} · ${d.unitCount} ${fmt.unitWord} · ${formatFileSize(d.sizeBytes)}${
                        d.createdAt
                          ? ` · ${new Date(d.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
                          : ""
                      }`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pl-13 sm:shrink-0 sm:justify-end sm:pl-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {classification && (
                      <button
                        type="button"
                        onClick={() => setSelectedCat((prev) => (prev === meta.id ? "all" : meta.id))}
                        title={`Bấm để lọc riêng lĩnh vực: ${classification.reason}`}
                        className="inline-flex min-h-7 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <CategoryBadge classification={classification} compact />
                      </button>
                    )}
                    <StatusBadge status={d.status} />
                  </div>
                  <DeleteDocumentButton id={d.id} title={d.title} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
