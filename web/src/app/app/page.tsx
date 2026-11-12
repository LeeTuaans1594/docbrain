import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowUpRight, FileText, Layers, Library, MessageSquareQuote, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyDocumentsWithClassification } from "@/features/documents/queries";
import { getCurrentUser, requireUser } from "@/server/dal/session";
import { getDeps } from "@/server/container";
import { listDueFlashcards } from "@/features/flashcards/service";
import { StatusBadge } from "@/features/documents/components/status-badge";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { resolveCategoryMeta, type ResolvedCategoryMeta } from "@/features/classification/classifier";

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
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
      <div>
        <h1 className="font-serif text-2xl font-bold tracking-tight sm:text-3xl" data-testid="dashboard-title">
          Chào {name}
        </h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Chọn một tài liệu bên dưới để tiếp tục đọc, hỏi đáp hoặc ôn tập thẻ ghi nhớ.
        </p>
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
  const [items, user, deps] = await Promise.all([listMyDocumentsWithClassification(), requireUser(), getDeps()]);
  const { due, totalCards } = await listDueFlashcards(deps, user.id);
  const ready = items.filter((item) => item.doc.status === "ready").length;
  const units = items.reduce((s, item) => s + item.doc.unitCount, 0);
  const stats = [
    { label: "Tổng tài liệu", value: items.length, icon: Library },
    { label: "Sẵn sàng để hỏi", value: ready, icon: MessageSquareQuote },
    { label: "Trang / mục đã đọc", value: units, icon: FileText },
    { label: `Thẻ cần ôn hôm nay (${totalCards} tổng)`, value: due.length, icon: Layers },
  ];

  // Dynamically derive existing categories from the user's documents
  const catMap = new Map<string, { meta: ResolvedCategoryMeta; count: number }>();
  for (const item of items) {
    const meta = resolveCategoryMeta(item.classification);
    const prev = catMap.get(meta.id);
    if (prev) {
      prev.count += 1;
    } else {
      catMap.set(meta.id, { meta, count: 1 });
    }
  }
  const existingCategories = Array.from(catMap.values()).sort((a, b) => {
    if (a.meta.id === "khac") return 1;
    if (b.meta.id === "khac") return -1;
    return b.count - a.count || a.meta.shortLabel.localeCompare(b.meta.shortLabel);
  });

  return (
    <div className="space-y-6">
      {/* Unified 4-column Scholarly Ledger Bar */}
      <div className="grid grid-cols-2 divide-x divide-y overflow-hidden rounded-xl border bg-card shadow-2xs sm:grid-cols-4 sm:divide-y-0">
        {stats.map((s) => (
          <div key={s.label} className="flex items-center gap-3.5 p-4 sm:p-5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <s.icon className="size-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="font-mono text-2xl font-semibold tracking-tight text-foreground">{s.value}</p>
              <p className="truncate text-xs text-muted-foreground" title={s.label}>
                {s.label}
              </p>
            </div>
          </div>
        ))}
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-semibold text-foreground">Tài liệu gần đây</h2>
          <div className="flex flex-wrap items-center gap-1.5" data-testid="dashboard-domain-shortcuts">
            {existingCategories.map(({ meta, count }) => (
              <Link
                key={meta.id}
                href={`/app/documents?cat=${meta.id}`}
                data-testid={`dashboard-filter-${meta.id}`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border bg-background px-2.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-muted hover:text-foreground"
                title={`Xem nhanh tài liệu ${meta.label}`}
              >
                <span aria-hidden>{meta.icon}</span>
                <span>{meta.shortLabel}</span>
                <span className="font-mono text-[11px] opacity-80">({count})</span>
              </Link>
            ))}
            <Link href="/app/documents" className="ml-1 text-xs font-medium text-primary hover:underline">
              Xem toàn bộ thư viện
            </Link>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card py-10 text-center text-sm text-muted-foreground">
            Chưa có tài liệu nào.{" "}
            <Link href="/app/documents" className="font-medium text-primary hover:underline">
              Tải tài liệu đầu tiên
            </Link>
          </div>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-2xs">
            {items.slice(0, 6).map(({ doc: d, classification }) => (
              <li key={d.id}>
                <Link
                  href={`/app/documents/${d.id}`}
                  className="flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-muted/40"
                >
                  <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium text-foreground">{d.title}</p>
                      {classification && <CategoryBadge classification={classification} compact />}
                    </div>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {d.kind.toUpperCase()} · {d.unitCount} {d.kind === "pdf" ? "trang" : "mục"}
                    </p>
                  </div>
                  <StatusBadge status={d.status} />
                  <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
