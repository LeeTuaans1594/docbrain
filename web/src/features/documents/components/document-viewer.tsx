import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { StudyGuideToolbar } from "@/features/study/study-guide-toolbar";
import { StudyPanel } from "@/features/study/study-panel";
import { getMyDocument } from "../queries";
import { StatusBadge } from "./status-badge";
import { DocumentReaderClient } from "./document-reader-client";
import { DeleteDocumentButton } from "./delete-document-button";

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
        {doc.status === "ready" ? (
          <StudyGuideToolbar
            documentId={doc.id}
            initialNote={
              (doc.progress.artifacts?.study_notes as { content?: string } | undefined)?.content ?? ""
            }
          />
        ) : (
          <StatusBadge status={doc.status} />
        )}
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

/** Guards AI Study tools when a document failed processing or is still embedding (prevents HTTP 400). */
export async function DocumentStudyGuard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getMyDocument(id);
  if (!data) notFound();
  const { doc } = data;

  if (doc.status !== "ready") {
    return (
      <div
        className="flex flex-col items-center justify-center gap-4 rounded-xl border border-destructive/25 bg-card p-8 text-center shadow-2xs"
        data-testid="doc-not-ready-guard"
      >
        <div className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-5" aria-hidden />
        </div>
        <div className="max-w-md space-y-1.5">
          <h2 className="text-base font-semibold text-foreground">
            {doc.status === "failed"
              ? "Tài liệu chưa thể kích hoạt công cụ AI"
              : "Tài liệu đang được xử lý..."}
          </h2>
          <p className="text-sm text-muted-foreground">
            {doc.error
              ? `Chi tiết kỹ thuật: ${doc.error}`
              : "Quá trình tạo chỉ mục tìm kiếm cho tài liệu này chưa hoàn tất. Bạn có thể xóa và tải lại tài liệu này (hoặc kiểm tra hạn mức API)."}
          </p>
        </div>
        <div className="flex items-center gap-2.5 pt-1">
          <Link
            href="/app/documents"
            className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> Quay lại Thư viện
          </Link>
          <DeleteDocumentButton id={doc.id} title={doc.title} />
        </div>
      </div>
    );
  }

  return <StudyPanel initialArtifacts={doc.progress.artifacts ?? {}} />;
}
