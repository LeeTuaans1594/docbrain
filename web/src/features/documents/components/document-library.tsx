import Link from "next/link";
import { connection } from "next/server";
import { FileText, FileType2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyDocuments } from "../queries";
import { StatusBadge } from "./status-badge";
import { DeleteDocumentButton } from "./delete-document-button";

export async function DocumentLibrary() {
  await connection(); // per-request data
  const docs = await listMyDocuments();

  if (docs.length === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="py-10 text-center text-sm text-muted-foreground" data-testid="library-empty">
          Chưa có tài liệu nào. Hãy tải lên tài liệu đầu tiên ở bên trái nhé!
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className="grid gap-3" data-testid="library-list">
      {docs.map((d) => (
        <li key={d.id}>
          <Card className="transition-shadow hover:shadow-md">
            <CardContent className="flex items-center gap-3 py-3">
              {d.kind === "pdf" ? (
                <FileText className="size-8 shrink-0 text-red-500" aria-hidden />
              ) : (
                <FileType2 className="size-8 shrink-0 text-blue-600" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <Link href={`/app/documents/${d.id}`} className="block truncate font-medium hover:underline">
                  {d.title}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {d.kind.toUpperCase()} · {d.unitCount} {d.kind === "pdf" ? "trang" : "mục"} ·{" "}
                  {(d.sizeBytes / 1024 / 1024).toFixed(2)} MB
                </p>
              </div>
              <StatusBadge status={d.status} />
              <DeleteDocumentButton id={d.id} title={d.title} />
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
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

