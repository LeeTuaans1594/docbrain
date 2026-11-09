import { Suspense } from "react";
import type { Metadata } from "next";
import { UploadPanel } from "@/features/documents/components/upload-panel";
import { DocumentLibrary, LibrarySkeleton } from "@/features/documents/components/document-library";

export const metadata: Metadata = { title: "Thư viện" };

export default function LibraryPage({ searchParams }: PageProps<"/app/documents">) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-bold tracking-tight">Thư viện tài liệu</h1>
        <p className="text-sm text-muted-foreground">
          Tải PDF hoặc Word lên. DocBrain tự động phân loại nhãn chủ đề học thuật (hoặc lọc tài liệu tạp nham) để kết nối
          tri thức khi hỏi đáp chéo.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,3fr)]">
        <section>
          <UploadPanel />
        </section>
        <section aria-labelledby="library-title" className="space-y-3">
          <h2 id="library-title" className="text-lg font-semibold">
            Tài liệu của bạn
          </h2>
          <Suspense fallback={<LibrarySkeleton />}>
            <DocumentLibrary searchParams={searchParams} />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
