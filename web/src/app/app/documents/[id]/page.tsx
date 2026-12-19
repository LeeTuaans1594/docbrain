import { Suspense } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  DocumentHeaderBar,
  DocumentStudyGuard,
  DocumentViewer,
} from "@/features/documents/components/document-viewer";
import { WorkspaceBodyGrid } from "@/features/study/workspace-shell";

export const maxDuration = 60;

export default function DocumentPage({ params, searchParams }: PageProps<"/app/documents/[id]">) {
  return (
    <div className="space-y-3">
      <Suspense fallback={<HeaderSkeleton />}>
        <DocumentHeaderBar params={params} />
      </Suspense>
      <Suspense fallback={<ViewerSkeleton />}>
        <WorkspaceBodyGrid
          viewerBody={
            <Suspense fallback={<ViewerSkeleton />}>
              <DocumentViewer params={params} searchParams={searchParams} />
            </Suspense>
          }
          studyPanel={
            <Suspense fallback={null}>
              <DocumentStudyGuard params={params} searchParams={searchParams} />
            </Suspense>
          }
        />
      </Suspense>
    </div>
  );
}

function HeaderSkeleton() {
  return (
    <Card>
      <CardContent className="h-12 animate-pulse bg-muted/40" />
    </Card>
  );
}

function ViewerSkeleton() {
  return (
    <Card>
      <CardContent className="h-96 animate-pulse bg-muted/40" />
    </Card>
  );
}
