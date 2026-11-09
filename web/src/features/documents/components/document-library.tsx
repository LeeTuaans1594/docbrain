import Link from "next/link";
import { connection } from "next/server";
import { FileText, FileType2, Tags } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  CATEGORY_META,
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_IDS,
  type DocumentCategory,
} from "@/features/classification/classifier";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { listMyDocumentsWithClassification } from "../queries";
import { StatusBadge } from "./status-badge";
import { DeleteDocumentButton } from "./delete-document-button";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function DocumentLibrary({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection(); // per-request data
  const items = await listMyDocumentsWithClassification();
  const sp = searchParams ? await searchParams : {};
  const rawCat = one(sp.cat);
  const activeCat = DOCUMENT_CATEGORY_IDS.includes(rawCat as DocumentCategory)
    ? (rawCat as DocumentCategory)
    : null;

  if (items.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-10 text-center text-sm text-muted-foreground" data-testid="library-empty">
          Chưa có tài liệu nào. Hãy tải lên tài liệu đầu tiên ở bên trái nhé!
        </CardContent>
      </Card>
    );
  }

  const counts: Record<string, number> = {};
  for (const it of items) {
    const c = it.classification?.category;
    if (c) counts[c] = (counts[c] ?? 0) + 1;
  }

  const filtered = activeCat
    ? items.filter((it) => it.classification?.category === activeCat)
    : items;

  return (
    <div className="space-y-3">
      {/* AI Topic Tag Filter Bar */}
      <div
        className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-card p-2 shadow-2xs"
        data-testid="library-category-filter"
      >
        <span className="inline-flex items-center gap-1 px-2 text-xs font-medium text-muted-foreground">
          <Tags className="size-3.5 text-primary" aria-hidden /> Nhãn AI:
        </span>
        <Link
          href="/app/documents"
          data-testid="filter-cat-all"
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
            !activeCat
              ? "bg-primary text-primary-foreground shadow-2xs"
              : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          Tất cả ({items.length})
        </Link>
        {DOCUMENT_CATEGORIES.map((meta) => {
          const count = counts[meta.id] ?? 0;
          const active = activeCat === meta.id;
          return (
            <Link
              key={meta.id}
              href={active ? "/app/documents" : `/app/documents?cat=${meta.id}`}
              data-testid={`filter-cat-${meta.id}`}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span aria-hidden>{meta.icon}</span>
              <span>{meta.shortLabel}</span>
              <span className="font-mono text-[10.5px] opacity-80">({count})</span>
            </Link>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            Chưa có tài liệu nào thuộc nhãn <b>{activeCat ? CATEGORY_META[activeCat].label : ""}</b>.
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
                    {classification && <CategoryBadge classification={classification} compact />}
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

export function LibrarySkeleton() {
  return (
    <div className="grid gap-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}
