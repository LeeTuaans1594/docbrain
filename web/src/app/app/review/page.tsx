import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, FileText, Layers, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { shortCiteLabel } from "@/features/chat/citations";
import { listDueFlashcards } from "@/features/flashcards/service";

export default function ReviewPage() {
  return (
    <div className="space-y-6" data-testid="review-page">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Repeat className="size-6 text-primary" aria-hidden /> Ôn tập ngắt quãng (SM-2)
        </h1>
        <p className="text-sm text-muted-foreground">
          Các thẻ ghi nhớ đến hạn ôn tập hôm nay từ toàn bộ thư viện tài liệu của bạn.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-56 w-full" />}>
        <DueReviewList />
      </Suspense>
    </div>
  );
}

async function DueReviewList() {
  await connection();
  const [user, deps] = await Promise.all([requireUser(), getDeps()]);
  const { due, totalCards } = await listDueFlashcards(deps, user.id);

  if (totalCards === 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="space-y-3 py-10 text-center text-sm text-muted-foreground">
          <Layers className="mx-auto size-8 text-primary/70" aria-hidden />
          <p>Bạn chưa tạo bộ Flashcard nào.</p>
          <Button asChild size="sm">
            <Link href="/app/documents">Mở tài liệu để tạo Flashcard</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (due.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-2 py-10 text-center text-sm" data-testid="review-all-done">
          <CheckCircle2 className="mx-auto size-8 text-emerald-600" aria-hidden />
          <p className="font-semibold">Tuyệt vời! Bạn đã ôn hết toàn bộ {totalCards} thẻ của hôm nay.</p>
          <p className="text-muted-foreground">Hệ thống SM-2 sẽ nhắc lại khi đến kỳ ôn tiếp theo.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3" data-testid="review-due-list">
      <p className="text-sm font-medium">
        Cần ôn hôm nay: <b>{due.length}</b> / {totalCards} thẻ
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {due.map((item) => (
          <li key={`${item.documentId}-${item.card.id}`}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col justify-between gap-3 p-4 text-sm">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1 truncate font-medium">
                      <FileText className="size-3.5 shrink-0 text-primary" aria-hidden />
                      {item.documentTitle}
                    </span>
                    <span
                      className="shrink-0 whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 text-primary"
                      title={item.card.source.label}
                    >
                      {shortCiteLabel(item.card.source.label, item.card.source.unitStart)}
                    </span>
                  </div>
                  <p className="font-semibold">{item.card.front}</p>
                  <p className="text-xs text-muted-foreground">{item.card.back}</p>
                </div>
                <div className="flex items-center justify-between border-t pt-2 text-xs text-muted-foreground">
                  <span>EF {item.card.easeFactor} · Chu kỳ {item.card.intervalDays}d</span>
                  <Link
                    href={`/app/documents/${item.documentId}?u=${item.card.source.unitStart}`}
                    className="font-medium text-primary hover:underline"
                  >
                    Vào học & chấm SM-2 →
                  </Link>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
