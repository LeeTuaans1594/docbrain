import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { FileText, Layers, Library, MessageSquareQuote, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyDocuments } from "@/features/documents/queries";
import { getCurrentUser, requireUser } from "@/server/dal/session";
import { getDeps } from "@/server/container";
import { listDueFlashcards } from "@/features/flashcards/service";
import { StatusBadge } from "@/features/documents/components/status-badge";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-16 w-full" />}>
        <Greeting />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Overview />
      </Suspense>
    </div>
  );
}

async function Greeting() {
  const user = await getCurrentUser();
  const name = user?.email.split("@")[0] ?? "bạn";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold" data-testid="dashboard-title">
          Chào {name} 👋
        </h1>
        <p className="text-sm text-muted-foreground">Hôm nay bạn muốn học tài liệu nào?</p>
      </div>
      <Button asChild>
        <Link href="/app/documents">
          <Upload /> Tải tài liệu
        </Link>
      </Button>
    </div>
  );
}

async function Overview() {
  await connection();
  const [docs, user, deps] = await Promise.all([listMyDocuments(), requireUser(), getDeps()]);
  const { due, totalCards } = await listDueFlashcards(deps, user.id);
  const ready = docs.filter((d) => d.status === "ready").length;
  const units = docs.reduce((s, d) => s + d.unitCount, 0);
  const stats = [
    { label: "Tài liệu", value: docs.length, icon: Library },
    { label: "Sẵn sàng để hỏi", value: ready, icon: MessageSquareQuote },
    { label: "Trang / mục đã đọc", value: units, icon: FileText },
    { label: `Thẻ cần ôn hôm nay (${totalCards} tổng)`, value: due.length, icon: Layers },
  ];
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 py-4">
              <s.icon className="size-8 text-primary" aria-hidden />
              <div>
                <p className="text-2xl font-bold">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <section className="space-y-2">
        <h2 className="font-semibold">Tài liệu gần đây</h2>
        {docs.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              Chưa có tài liệu nào.{" "}
              <Link href="/app/documents" className="text-primary hover:underline">
                Tải tài liệu đầu tiên
              </Link>
            </CardContent>
          </Card>
        ) : (
          <ul className="grid gap-2">
            {docs.slice(0, 5).map((d) => (
              <li key={d.id}>
                <Link
                  href={`/app/documents/${d.id}`}
                  className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3 hover:shadow-sm"
                >
                  <FileText className="size-5 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>
                  <StatusBadge status={d.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

