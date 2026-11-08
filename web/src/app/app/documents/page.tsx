import { Suspense } from "react";
import type { Metadata } from "next";
import { UploadPanel } from "@/features/documents/components/upload-panel";
import { DocumentLibrary, LibrarySkeleton } from "@/features/documents/components/document-library";

export const metadata: Metadata = { title: "Thư viện" };

export default function LibraryPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Thư viện tài liệu</h1>
        <p className="text-sm text-muted-foreground">
          Tải PDF hoặc Word lên. DocBrain đọc ngay trên máy bạn rồi chuẩn bị để hỏi đáp, tóm tắt, làm quiz.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section>
          <UploadPanel />
        </section>
        <section aria-labelledby="library-title" className="space-y-3">
          <h2 id="library-title" className="text-lg font-semibold">
            Tài liệu của bạn
          </h2>
          <Suspense fallback={<LibrarySkeleton />}>
            <DocumentLibrary />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
