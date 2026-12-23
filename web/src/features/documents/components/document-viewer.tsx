import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { diagnoseDocumentWithDocBrainNet } from "@/features/analyzer/docbrain-net";
import { DocBrainNetInspector } from "@/features/analyzer/components/docbrain-net-inspector";
import { StudyGuideToolbar } from "@/features/study/study-guide-toolbar";
import { StudyPanel } from "@/features/study/study-panel";
import type { WorkspaceTab } from "@/features/study/workspace-state";
import { getDeps } from "@/server/container";
import { getMyDocument } from "../queries";
import { StatusBadge } from "./status-badge";
import { DocumentReaderClient } from "./document-reader-client";
import { DeleteDocumentButton } from "./delete-document-button";
import { RetryDocumentButton } from "./retry-document-button";

const SERVER_VALID_TABS: ReadonlySet<string> = new Set<WorkspaceTab>([
  "concepts",
  "chat",
  "summary",
  "quiz",
  "flashcards",
  "mindmap",
]);

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Slim Top Context Bar for `/app/documents/[id]`. */
export async function DocumentHeaderBar({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, deps] = await Promise.all([getMyDocument(id), getDeps()]);
  if (!data) notFound();
  const { doc, units, classification } = data;
  const isZeroTokenMode = deps.aiOperatingMode === "autonomous";
  const diagnosticReport =
    doc.status === "ready" && units.length > 0
      ? diagnoseDocumentWithDocBrainNet(doc.title, units, classification)
      : null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/75 bg-card px-3 py-2.5 studio-card sm:flex-nowrap sm:gap-2.5 sm:px-4">
      <Link
        href="/app/documents"
        className="order-1 inline-flex shrink-0 items-center gap-1 rounded-md border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden /> Thư viện
      </Link>

      <h1
        className="order-3 w-full truncate font-serif text-base font-bold tracking-tight text-foreground sm:order-2 sm:w-auto sm:min-w-0 sm:flex-1 sm:text-xl"
        data-testid="doc-title"
        title={doc.title}
      >
        {doc.title}
      </h1>

      <div className="order-2 flex w-full flex-wrap items-center justify-end gap-1 sm:order-3 sm:w-auto sm:shrink-0 sm:gap-2">
        {isZeroTokenMode && (
          <Link
            href="/app/settings"
            data-testid="workspace-zero-token-badge"
            title="Đang chạy chế độ Cục bộ 0-Token (bấm để đổi chế độ trong Cài đặt)"
            className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
          >
            <span>0-Token</span>
          </Link>
        )}
        {classification && <CategoryBadge classification={classification} compact />}
        {diagnosticReport && <DocBrainNetInspector documentId={doc.id} report={diagnosticReport} />}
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
export async function DocumentStudyGuard({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = searchParams ? await searchParams : {};
  const data = await getMyDocument(id);
  if (!data) notFound();
  const { doc, units, classification } = data;

  if (doc.status !== "ready") {
    const hasStoredUnits = units.length > 0;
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
            {hasStoredUnits
              ? `Nội dung văn bản (${units.length} phần) đã được lưu an toàn. Bạn hãy bấm "Kích hoạt lại công cụ AI" bên dưới để tạo lại chỉ mục tìm kiếm ngay lập tức mà không cần tải lại file.`
              : doc.error
                ? `Chi tiết kỹ thuật: ${doc.error}`
                : "Quá trình tạo chỉ mục tìm kiếm cho tài liệu này chưa hoàn tất. Bạn có thể xóa và tải lại tài liệu này."}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {doc.status === "failed" && hasStoredUnits && <RetryDocumentButton id={doc.id} />}
          <Link
            href="/app/documents"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> Quay lại Thư viện
          </Link>
          <DeleteDocumentButton id={doc.id} title={doc.title} redirectTo="/app/documents" showLabel />
        </div>
      </div>
    );
  }

  const rawTab = one(sp.tab);
  const requestedTab = rawTab && SERVER_VALID_TABS.has(rawTab) ? (rawTab as WorkspaceTab) : undefined;
  const initialNote =
    (doc.progress.artifacts?.study_notes as { content?: string } | undefined)?.content ?? "";
  const initialHighlights =
    units.length > 0
      ? diagnoseDocumentWithDocBrainNet(doc.title, units, classification).topHighlights.map((h) => ({
          text: h.text,
          unitLabel: h.unitLabel,
        }))
      : [];

  return (
    <StudyPanel
      documentId={doc.id}
      documentTitle={doc.title}
      initialTab={requestedTab}
      initialNote={initialNote}
      initialClassification={classification}
      initialHighlights={initialHighlights}
      initialArtifacts={doc.progress.artifacts ?? {}}
    />
  );
}
