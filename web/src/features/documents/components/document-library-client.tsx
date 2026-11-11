"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileText, FileType2, Search, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type DocumentClassification,
} from "@/features/classification/classifier";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import type { DocumentRecord } from "../types";
import { StatusBadge } from "./status-badge";
import { DeleteDocumentButton } from "./delete-document-button";

export interface LibraryItem {
  doc: DocumentRecord;
  classification: DocumentClassification;
}

const SEARCH_ALIASES: Record<DocumentCategory, string> = {
  cntt: "cntt it cs computer science ai ml data lap trinh phan mem co so du lieu",
  toan: "toan math mathematics calculus algebra statistics giai tich dai so xac suat thong ke",
  "kinh-te": "kinh te econ economics finance business accounting marketing tai chinh ke toan quan tri",
  "khoa-hoc": "khoa hoc science physics chemistry biology vat ly hoa hoc sinh hoc",
  "xa-hoi": "xa hoi law legal history philosophy psychology luat phap luat lich su triet hoc",
  khac: "khac other noise ngoai chuyen nganh ghi chu",
};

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
  const initialCat = searchParams.get("cat") as DocumentCategory | null;
  const validInitial =
    initialCat && DOCUMENT_CATEGORIES.some((c) => c.id === initialCat) ? initialCat : "all";

  const [selectedCat, setSelectedCat] = useState<DocumentCategory | "all">(validInitial);
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: items.length };
    for (const c of DOCUMENT_CATEGORIES) map[c.id] = 0;
    for (const item of items) {
      const cat = item.classification?.category ?? "khac";
      map[cat] = (map[cat] ?? 0) + 1;
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = foldSearch(query);
    return items.filter(({ doc, classification }) => {
      const cat = classification?.category ?? "khac";
      if (selectedCat !== "all" && cat !== selectedCat) return false;
      if (!q) return true;
      const haystack = foldSearch(
        `${doc.title} ${classification?.reason ?? ""} ${(classification?.matchedTerms ?? []).join(" ")} ${SEARCH_ALIASES[cat] ?? ""}`,
      );
      return haystack.includes(q);
    });
  }, [items, selectedCat, query]);

  return (
    <div className="space-y-3.5" data-testid="library-filter-container">
      {/* Search + Domain Filter Bar */}
      <div className="space-y-2.5 rounded-xl border bg-card p-3 shadow-2xs">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh theo tên bài hoặc lĩnh vực (vd: math, giải tích, kinh tế, csdl…)"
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
          aria-label="Lọc theo lĩnh vực chuyên ngành"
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
            <span className="font-mono text-[11px] opacity-85">({counts.all})</span>
          </button>

          {DOCUMENT_CATEGORIES.map((cat) => {
            const count = counts[cat.id] ?? 0;
            const active = selectedCat === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`filter-category-${cat.id}`}
                onClick={() => setSelectedCat(active ? "all" : cat.id)}
                className={cn(
                  "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                    : count > 0
                      ? "bg-background text-foreground/85 hover:bg-muted"
                      : "bg-muted/30 text-muted-foreground/60 hover:bg-muted/60 hover:text-muted-foreground",
                )}
                title={cat.description}
              >
                <span aria-hidden>{cat.icon}</span>
                <span>{cat.shortLabel}</span>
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
        <ul className="grid gap-3" data-testid="library-list">
          {filtered.map(({ doc: d, classification }) => (
            <li key={d.id}>
              <Card className="transition-shadow hover:shadow-md">
                <CardContent className="flex flex-wrap items-center gap-3 py-3">
                  {d.kind === "pdf" ? (
                    <FileText className="size-8 shrink-0 text-red-500" aria-hidden />
                  ) : (
                    <FileType2 className="size-8 shrink-0 text-blue-600" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <Link href={`/app/documents/${d.id}`} className="block truncate font-medium hover:underline">
                      {d.title}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {d.kind.toUpperCase()} · {d.unitCount} {d.kind === "pdf" ? "trang" : "mục"} ·{" "}
                      {(d.sizeBytes / 1024 / 1024).toFixed(2)} MB
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {classification && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCat((prev) =>
                            prev === classification.category ? "all" : classification.category,
                          )
                        }
                        title={`Bấm để lọc riêng lĩnh vực: ${classification.reason}`}
                        className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <CategoryBadge classification={classification} compact />
                      </button>
                    )}
                    <StatusBadge status={d.status} />
                    <DeleteDocumentButton id={d.id} title={d.title} />
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
