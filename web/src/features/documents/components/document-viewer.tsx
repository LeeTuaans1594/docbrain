import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { getMyDocument } from "../queries";
import { StatusBadge } from "./status-badge";
import { highlightSegments } from "../highlight";
import { ScrollToHighlight } from "./scroll-to-highlight";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/app/documents" className="text-sm text-muted-foreground hover:underline">
          ← Thư viện
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold" data-testid="doc-title">
          {doc.title}
        </h1>
        <StatusBadge status={doc.status} />
      </div>

      {units.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Tài liệu chưa có nội dung (đang xử lý hoặc bị lỗi{doc.error ? `: ${doc.error}` : ""}).
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
          <nav aria-label="Mục lục tài liệu" className="md:sticky md:top-20 md:self-start">
            <Card>
              <CardContent className="max-h-[70vh] overflow-y-auto p-2">
                <ol className="space-y-0.5 text-sm" data-testid="unit-list">
                  {units.map((u) => (
                    <li key={u.index}>
                      <Link
                        href={href(u.index)}
                        aria-current={u.index === current?.index ? "page" : undefined}
                        className={cn(
                          "block truncate rounded px-2 py-1 hover:bg-muted",
                          u.index === current?.index && "bg-primary/10 font-medium text-primary",
                        )}
                        title={u.label}
                      >
                        {u.label}
                      </Link>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          </nav>

          <article className="min-w-0">
            <Card>
              <CardContent className="space-y-4 py-5">
                <div className="flex items-center justify-between gap-2 border-b pb-3">
                  <h2 className="font-semibold" data-testid="unit-label">
                    {current.label}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {pos + 1}/{units.length}
                  </span>
                </div>
                <div className="whitespace-pre-line leading-7" data-testid="unit-text">
                  {highlightSegments(current.text, quote).map((seg, j) =>
                    seg.hit ? (
                      <mark key={j} className="rounded bg-yellow-200 px-0.5" data-testid="highlight">
                        {seg.text}
                      </mark>
                    ) : (
                      <span key={j}>{seg.text}</span>
                    ),
                  )}
                </div>
                {quote && <ScrollToHighlight />}
                <div className="flex justify-between border-t pt-3">
                  {prev ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={href(prev.index)}>
                        <ChevronLeft /> Trước
                      </Link>
                    </Button>
                  ) : (
                    <span />
                  )}
                  {next ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={href(next.index)}>
                        Sau <ChevronRight />
                      </Link>
                    </Button>
                  ) : (
                    <span />
                  )}
                </div>
              </CardContent>
            </Card>
          </article>
        </div>
      )}
    </div>
  );
}

