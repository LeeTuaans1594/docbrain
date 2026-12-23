import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Columns3 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyDocumentsWithClassification } from "@/features/documents/queries";
import { CompareClient } from "@/features/compare/components/compare-client";

export const metadata: Metadata = { title: "So sánh tài liệu" };

export default function ComparePage() {
  return (
    <div className="space-y-6" data-testid="compare-page">
      <div>
        <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-0.5 text-xs font-medium text-primary">
          <Columns3 className="size-3.5" aria-hidden /> Đối chiếu chuyên sâu liên tài liệu
        </div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          So sánh đa tài liệu
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Đối chiếu song song các khái niệm, phương pháp và luận điểm giữa 2–4 tài liệu kèm trích dẫn trang gốc.
        </p>
      </div>

      <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
        <CompareLoader />
      </Suspense>
    </div>
  );
}

async function CompareLoader() {
  await connection();
  const items = await listMyDocumentsWithClassification();
  const readyDocs = items.filter((x) => x.doc.status === "ready");
  return <CompareClient readyDocs={readyDocs} />;
}

