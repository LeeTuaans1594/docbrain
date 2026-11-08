import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DocumentViewer } from "@/features/documents/components/document-viewer";
import { ChatPanel } from "@/features/chat/components/chat-panel";

export default function DocumentPage(props: PageProps<"/app/documents/[id]">) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Suspense fallback={<Skeleton className="h-[70vh] w-full" />}>
        <DocumentViewer params={props.params} searchParams={props.searchParams} />
      </Suspense>
      {/* Outside the viewer's Suspense so chat state survives citation navigation. */}
      <Suspense fallback={<Skeleton className="h-[70vh] w-full" />}>
        <ChatPanel />
      </Suspense>
    </div>
  );
}
