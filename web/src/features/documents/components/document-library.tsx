import { connection } from "next/server";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyDocumentsWithClassification } from "../queries";
import { DocumentLibraryClient } from "./document-library-client";

export async function DocumentLibrary() {
  await connection(); // per-request data
  const items = await listMyDocumentsWithClassification();

  if (items.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-10 text-center text-sm text-muted-foreground" data-testid="library-empty">
          Chưa có tài liệu nào. Hãy tải lên tài liệu đầu tiên ở bên trái nhé!
        </CardContent>
      </Card>
    );
  }

  return <DocumentLibraryClient items={items} />;
}

export function LibrarySkeleton() {
  return (
    <div className="grid gap-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  );
}
