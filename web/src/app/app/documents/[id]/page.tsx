import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DocumentViewer } from "@/features/documents/components/document-viewer";
import { StudyPanel } from "@/features/study/study-panel";

export default function DocumentPage(props: PageProps<"/app/documents/[id]">) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(460px,0.95fr)] xl:grid-cols-[minmax(0,1.08fr)_minmax(520px,0.92fr)]">
      <Suspense fallback={<Skeleton className="h-[78vh] w-full" />}>
        <DocumentViewer params={props.params} searchParams={props.searchParams} />
      </Suspense>
      {/* Outside the viewer's Suspense so study state survives citation navigation. */}
      <Suspense fallback={<Skeleton className="h-[78vh] w-full" />}>
        <StudyPanel />
      </Suspense>
    </div>
  );
}
