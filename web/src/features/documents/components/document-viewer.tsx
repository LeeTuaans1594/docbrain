import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { StudyGuideToolbar } from "@/features/study/study-guide-toolbar";
import { getMyDocument } from "../queries";
import { StatusBadge } from "./status-badge";
import { DocumentReaderClient } from "./document-reader-client";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Slim Top Context Bar for `/app/documents/[id]`. */
export async function DocumentHeaderBar({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getMyDocument(id);
  if (!data) notFound();
  const { doc, classification } = data;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border bg-card px-4 py-2.5 shadow-2xs">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5 sm:flex-nowrap">
        <Link
          href="/app/documents"
          className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden /> Thư viện
        </Link>
        <h1
          className="order-last w-full truncate font-serif text-base font-bold tracking-tight text-foreground sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 sm:text-xl"
          data-testid="doc-title"
          title={doc.title}
        >
          {doc.title}
        </h1>
        {classification && <CategoryBadge classification={classification} compact />}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <StudyGuideToolbar documentId={doc.id} />
        {doc.status !== "ready" && <StatusBadge status={doc.status} />}
      </div>
    </div>
  );
}

/** F03: Continuous scrollable document reader; `?u=N&q=...` jumps to & highlights a cited quote. */
export async function DocumentViewer({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const data = await getMyDocument(id);
  if (!data) notFound();
  const { doc, units } = data;

  const requested = Number(one(sp.u) ?? 1);
  const quote = one(sp.q);

  if (units.length === 0) {
    return (
      <div className="rounded-xl border bg-card py-12 text-center text-sm text-muted-foreground shadow-2xs">
        Tài liệu chưa có nội dung (đang xử lý hoặc bị lỗi{doc.error ? `: ${doc.error}` : ""}).
      </div>
    );
  }

  return <DocumentReaderClient units={units} initialUnit={requested} quote={quote} />;
}
