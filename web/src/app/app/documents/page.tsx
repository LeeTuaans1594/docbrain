import { Suspense } from "react";
import type { Metadata } from "next";
import { UploadPanel } from "@/features/documents/components/upload-panel";
import { DocumentLibrary, LibrarySkeleton } from "@/features/documents/components/document-library";

export const metadata: Metadata = { title: "Thư viện" };

export default function LibraryPage() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Thư viện tài liệu</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Hỗ trợ PDF, Word (.docx), Slide (.pptx), Markdown &amp; Text — tự động phân loại lĩnh vực để liên kết tri thức cùng môn học.
          </p>
        </div>
      </div>

      {/* Sleek full-width compact upload bar (replaces the old 35%-width empty dashed column) */}
      <UploadPanel />

      {/* Full-width Document Library */}
      <section aria-labelledby="library-title" className="space-y-3">
        <h2 id="library-title" className="sr-only">
          Tài liệu của bạn
        </h2>
        <Suspense fallback={<LibrarySkeleton />}>
          <DocumentLibrary />
        </Suspense>
      </section>
    </div>
  );
}
