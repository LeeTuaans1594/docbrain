import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Layers, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { listDueFlashcards } from "@/features/flashcards/service";
import { ReviewDeckClient } from "@/features/flashcards/components/review-deck-client";

export default function ReviewPage() {
  return (
    <div className="space-y-6" data-testid="review-page">
      <div className="mx-auto max-w-2xl text-center">
        <div className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/8 px-3 py-1 text-xs font-medium text-primary">
          <Repeat className="size-3.5" aria-hidden /> Ôn tập chủ động SuperMemo-2
        </div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Phiên ôn tập hôm nay
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tự nhẩm đáp án trước khi lật thẻ để kích hoạt Active Recall tối đa.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="mx-auto h-72 max-w-2xl rounded-2xl" />}>
        <DueReviewDeck />
      </Suspense>
    </div>
  );
}

async function DueReviewDeck() {
  await connection();
  const [user, deps] = await Promise.all([requireUser(), getDeps()]);
  const { due, totalCards } = await listDueFlashcards(deps, user.id);

  if (totalCards === 0) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground studio-card">
        <Layers className="mx-auto mb-3 size-9 text-primary/70" aria-hidden />
        <p className="font-medium text-foreground">Bạn chưa tạo bộ Flashcard nào.</p>
        <p className="mt-1 text-xs">Mở một tài liệu bất kỳ và bấm tab Thẻ ghi nhớ để AI tạo bộ thẻ ôn tập.</p>
        <Button asChild size="sm" className="mt-4">
          <Link href="/app/documents">Mở thư viện tài liệu</Link>
        </Button>
      </div>
    );
  }

  return <ReviewDeckClient initialDue={due} totalCards={totalCards} />;
}
