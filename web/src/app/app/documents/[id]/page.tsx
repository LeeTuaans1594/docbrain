import { Suspense } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { DocumentViewer } from "@/features/documents/components/document-viewer";
import { StudyPanel } from "@/features/study/study-panel";

export default function DocumentPage({ params, searchParams }: PageProps<"/app/documents/[id]">) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(480px,0.96fr)] xl:grid-cols-[minmax(0,1.04fr)_minmax(540px,0.96fr)]">
      <Suspense fallback={<ViewerSkeleton />}>
        <DocumentViewer params={params} searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <StudyPanel />
      </Suspense>
    </div>
  );
}

function ViewerSkeleton() {
  return (
    <Card>
      <CardContent className="h-96 animate-pulse bg-muted/40" />
    </Card>
  );
}
