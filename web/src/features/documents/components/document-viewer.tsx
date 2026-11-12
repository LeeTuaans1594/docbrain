import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel } from "@/features/chat/citations";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { ReaderModeBanner, WorkspaceModeToggle } from "@/features/study/workspace-shell";
import { StudyGuideToolbar } from "@/features/study/study-guide-toolbar";
import { getMyDocument } from "../queries";
import { StatusBadge } from "./status-badge";
import { highlightSegments } from "../highlight";
import { ScrollToHighlight } from "./scroll-to-highlight";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function stripDuplicateLeadingHeading(label: string, text: string): string {
  const headingSuffix = label.replace(/^(?:Mục|Phần|Trang)\s+\d+(?::\s*)?/i, "").trim();
  if (!headingSuffix) return text;
  const lines = text.split("\n");
  if (lines.length > 1 && lines[0].trim().toLowerCase() === headingSuffix.toLowerCase()) {
    const rest = lines.slice(1).join("\n").trim();
    if (rest.length > 0) return rest;
  }
  return text;
}

/** Top Context Bar for `/app/documents/[id]` — always visible across all tools. */
export async function DocumentHeaderBar({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getMyDocument(id);
  if (!data) notFound();
  const { doc, classification } = data;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border bg-card px-4 py-2.5 shadow-2xs">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <Link
          href="/app/documents"
          className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> Thư viện
        </Link>
        <h1
          className="min-w-0 flex-1 truncate font-serif text-lg font-bold tracking-tight text-foreground sm:text-xl"
          data-testid="doc-title"
          title={doc.title}
        >
          {doc.title}
        </h1>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {classification && <CategoryBadge classification={classification} compact />}
        <StudyGuideToolbar documentId={doc.id} />
        <WorkspaceModeToggle />
        <StatusBadge status={doc.status} />
      </div>
    </div>
  );
}

/** F03: read the document unit by unit; `?u=N` selects the unit, `?q=` highlights a quote (citations). */
export async function DocumentViewer({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const data = await getMyDocument(id);
  if (!data) notFound();
  const { doc, units } = data;

  const requested = Number(one(sp.u) ?? 1);
  const current = units.find((u) => u.index === requested) ?? units[0];
  const quote = one(sp.q);
  const pos = current ? units.indexOf(current) : -1;
  const prev = pos > 0 ? units[pos - 1] : null;
  const next = pos >= 0 && pos < units.length - 1 ? units[pos + 1] : null;
  const href = (u: number) => `/app/documents/${doc.id}?u=${u}`;

  return (
    <div className="flex flex-col">
      <ReaderModeBanner />
      {units.length === 0 ? (
        <div className="rounded-xl border bg-card py-12 text-center text-sm text-muted-foreground shadow-2xs">
          Tài liệu chưa có nội dung (đang xử lý hoặc bị lỗi{doc.error ? `: ${doc.error}` : ""}).
        </div>
      ) : (
        <div className="flex flex-col overflow-hidden rounded-xl border bg-card shadow-2xs">
          {/* Unified Horizontal Index Ribbon */}
          <nav
            aria-label="Mục lục tài liệu"
            className="flex items-center justify-between gap-2 border-b bg-muted/35 px-3 py-2"
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
                <BookOpen className="size-3.5 text-primary" aria-hidden />
                <span className="hidden sm:inline">Mục lục:</span>
              </span>
              <ol
                className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5 [scrollbar-width:thin]"
                data-testid="unit-list"
              >
                {units.map((u) => {
                  const active = u.index === current?.index;
                  const short = shortCiteLabel(u.label, u.index);
                  return (
                    <li key={u.index} className="shrink-0">
                      <Link
                        href={href(u.index)}
                        aria-current={active ? "page" : undefined}
                        title={u.label}
                        className={cn(
                          "inline-flex items-center whitespace-nowrap rounded-md px-2 py-1 font-mono text-xs font-medium transition-colors",
                          active
                            ? "bg-primary text-primary-foreground shadow-2xs"
                            : "bg-background/80 text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <span>{short}</span>
                        {short !== u.label && <span className="sr-only"> — {u.label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
            <span className="shrink-0 rounded-md border bg-background px-2 py-0.5 font-mono text-xs text-muted-foreground">
              {pos + 1}/{units.length}
            </span>
          </nav>

          {/* Monograph Reading Sheet */}
          <article className="flex min-w-0 flex-col justify-between p-5 sm:p-6">
            <div className="space-y-4">
              <header className="border-b border-border/80 pb-3.5">
                <h2
                  className="font-serif text-lg font-semibold leading-snug text-foreground sm:text-xl"
                  data-testid="unit-label"
                >
                  {current.label}
                </h2>
              </header>

              <div
                className="max-w-[74ch] whitespace-pre-line font-serif text-[16px] leading-8 text-foreground/95"
                data-testid="unit-text"
              >
                {highlightSegments(stripDuplicateLeadingHeading(current.label, current.text), quote).map((seg, j) =>
                  seg.hit ? (
                    <mark
                      key={j}
                      className="rounded-sm bg-amber-200/85 px-1 py-0.5 text-slate-950 shadow-2xs dark:bg-amber-400/30 dark:text-amber-100"
                      data-testid="highlight"
                    >
                      {seg.text}
                    </mark>
                  ) : (
                    <span key={j}>{seg.text}</span>
                  ),
                )}
              </div>
              {quote && <ScrollToHighlight />}
            </div>

            <footer className="mt-6 flex items-center justify-between border-t border-border/80 pt-4">
              {prev ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={href(prev.index)}>
                    <ChevronLeft /> Trước
                  </Link>
                </Button>
              ) : (
                <span />
              )}
              <span className="font-mono text-xs text-muted-foreground">
                Đơn vị {pos + 1} / {units.length}
              </span>
              {next ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={href(next.index)}>
                    Sau <ChevronRight />
                  </Link>
                </Button>
              ) : (
                <span />
              )}
            </footer>
          </article>
        </div>
      )}
    </div>
  );
}
