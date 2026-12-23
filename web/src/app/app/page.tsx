import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowUpRight,
  BookOpenCheck,
  FileCode2,
  FileText,
  FileType2,
  FolderKanban,
  Layers,
  Library,
  Presentation,
  Target,
  Upload,
} from "lucide-react";
import { cn, formatDocKind } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyDocumentsWithClassification } from "@/features/documents/queries";
import { getCurrentUser, requireUser } from "@/server/dal/session";
import { getDeps } from "@/server/container";
import { listDueFlashcards } from "@/features/flashcards/service";
import { StatusBadge } from "@/features/documents/components/status-badge";
import { CategoryBadge } from "@/features/classification/components/category-badge";
import { resolveCategoryMeta, type ResolvedCategoryMeta } from "@/features/classification/classifier";
import { QUIZ_HISTORY_KEY, type QuizHistoryArtifact } from "@/features/quiz/schema";
import { CONCEPTS_CACHE_KEY, computeConceptMastery, type ConceptsArtifact } from "@/features/concepts/schema";
import { shortCiteLabel } from "@/features/chat/citations";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<Skeleton className="h-14 w-full rounded-xl" />}>
        <Greeting />
      </Suspense>
      <Suspense fallback={<DashboardSkeleton />}>
        <Overview />
      </Suspense>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

async function Greeting() {
  const user = await getCurrentUser();
  const name = user?.email.split("@")[0] ?? "bạn";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl" data-testid="dashboard-title">
          Xin chào, {name}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Chọn một tài liệu bên dưới để tiếp tục đọc hiểu, luyện Quiz hoặc ôn tập thẻ SM-2.
        </p>
      </div>
      <Button asChild variant="outline" className="gap-2 border-border/85 bg-card text-foreground shadow-2xs hover:border-primary/40 hover:bg-card">
        <Link href="/app/documents">
          <Upload className="size-4" aria-hidden /> Tải tài liệu mới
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

  // Dynamically derive existing categories from the user's documents
  const catMap = new Map<string, { meta: ResolvedCategoryMeta; count: number }>();
  for (const item of items) {
    const meta = resolveCategoryMeta(item.classification);
    const prev = catMap.get(meta.id);
    if (prev) prev.count += 1;
    else catMap.set(meta.id, { meta, count: 1 });
  }
  const existingCategories = Array.from(catMap.values()).sort((a, b) => {
    if (a.meta.id === "khac") return 1;
    if (b.meta.id === "khac") return -1;
    return b.count - a.count || a.meta.shortLabel.localeCompare(b.meta.shortLabel);
  });

  // Compute real average Quiz Mastery % & Weak-Spot Units
  let masterySum = 0;
  let masteryCount = 0;
  const globalWeakSpots: {
    docId: string;
    docTitle: string;
    unitStart: number;
    label: string;
    snippet: string;
    missCount: number;
  }[] = [];

  for (const item of items) {
    const qh = item.doc.progress.artifacts?.[QUIZ_HISTORY_KEY] as QuizHistoryArtifact | undefined;
    if (qh && qh.attempts.length > 0) {
      masterySum += qh.masteryPercentage;
      masteryCount += 1;
    }
    if (qh?.weakUnits?.length) {
      for (const w of qh.weakUnits) {
        globalWeakSpots.push({
          docId: item.doc.id,
          docTitle: item.doc.title,
          unitStart: w.unitStart,
          label: w.label,
          snippet: w.snippet,
          missCount: w.missCount,
        });
      }
    }
  }
  globalWeakSpots.sort((a, b) => b.missCount - a.missCount);
  const avgMastery = masteryCount > 0 ? `${Math.round(masterySum / masteryCount)}%` : "—";

  // Deterministic Daily Next-Action Engine (0 tokens, 0 extra DB queries): guides students straight to highest-impact task
  const readyItems = items.filter((item) => item.doc.status === "ready");
  const untestedDoc = readyItems.find((item) => {
    const qh = item.doc.progress.artifacts?.[QUIZ_HISTORY_KEY] as QuizHistoryArtifact | undefined;
    return !qh || qh.attempts.length === 0;
  });
  const topWeakSpot = globalWeakSpots[0];
  const nextAction =
    due.length > 0
      ? {
          badge: "Ưu tiên #1 · Spaced Repetition",
          title: `Ôn ngay ${due.length} thẻ nhớ đang đến hạn`,
          detail: "Giữ trí nhớ bền vững trước khi quên theo chu kỳ lặp lại ngắt quãng.",
          cta: "Ôn thẻ ngay",
          href: "/app/review",
        }
      : topWeakSpot
        ? {
            badge: "Ưu tiên #1 · Lỗ hổng kiến thức",
            title: `Luyện lại ${shortCiteLabel(topWeakSpot.label, topWeakSpot.unitStart)} — ${topWeakSpot.docTitle}`,
            detail: `Bạn đã làm sai ${topWeakSpot.missCount} lần ở mục này. Thử xoáy sâu trước khi sang bài mới.`,
            cta: "Luyện vùng yếu",
            href: `/app/documents/${topWeakSpot.docId}?u=${topWeakSpot.unitStart}&q=${encodeURIComponent(topWeakSpot.snippet)}&tab=quiz`,
          }
        : untestedDoc
          ? {
              badge: "Gợi ý hôm nay · Kiểm tra nhanh",
              title: `Tự kiểm tra 5 câu với "${untestedDoc.doc.title}"`,
              detail: "Đừng chỉ đọc tóm tắt — tự làm Quiz ngắn giúp phát hiện sớm phần chưa vững.",
              cta: "Làm Quiz ngay",
              href: `/app/documents/${untestedDoc.doc.id}?tab=quiz`,
            }
          : readyItems[0]
            ? {
                badge: "Tiếp tục học",
                title: `Ôn lại trọng tâm "${readyItems[0].doc.title}"`,
                detail: "Củng cố các ý cốt lõi và tự giảng lại bằng phương pháp Feynman.",
                cta: "Mở tài liệu",
                href: `/app/documents/${readyItems[0].doc.id}?tab=concepts`,
              }
            : null;

  const stats = [
    {
      label: "Tài liệu sẵn sàng",
      value: `${ready}/${items.length}`,
      hint: "Có thể hỏi đáp AI ngay",
      icon: Library,
      accentClass: "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground",
      href: "/app/documents",
    },
    {
      label: "Độ chính xác Quiz",
      value: avgMastery,
      hint: masteryCount > 0 ? `Trung bình ${masteryCount} tài liệu (chỉ tính Quiz)` : "Chưa có bài kiểm tra",
      icon: BookOpenCheck,
      accentClass:
        "bg-emerald-500/12 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white dark:text-emerald-400",
      href: "/app/documents",
    },
    {
      label: "Thẻ SM-2 đến hạn",
      value: String(due.length),
      hint: totalCards > 0 ? `Trên tổng ${totalCards} thẻ` : "Tạo thẻ từ tài liệu",
      icon: Layers,
      accentClass:
        "bg-amber-500/12 text-amber-700 group-hover:bg-amber-600 group-hover:text-white dark:text-amber-400",
      href: "/app/review",
    },
    {
      label: "Lĩnh vực đang học",
      value: String(existingCategories.filter((c) => c.meta.id !== "khac").length),
      hint: "Tự động phân loại AI",
      icon: FolderKanban,
      accentClass: "bg-sky-500/12 text-sky-700 group-hover:bg-sky-600 group-hover:text-white dark:text-sky-400",
      href: "/app/documents",
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Deterministic Daily Next-Action Card (cuts onboarding decision paralysis) */}
      {nextAction && (
        <section
          data-testid="dashboard-next-action"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 border-l-[3px] border-l-primary bg-gradient-to-r from-primary/[0.07] via-card to-card px-4 py-3.5 studio-card dark:from-[#23294A]/70 dark:via-card dark:to-card sm:px-5"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-[11px] font-semibold tracking-wide text-primary">{nextAction.badge}</p>
            <h2 className="truncate text-sm font-semibold text-foreground sm:text-base">{nextAction.title}</h2>
            <p className="text-xs text-muted-foreground">{nextAction.detail}</p>
          </div>
          <Button asChild size="sm" className="w-full shrink-0 gap-1.5 sm:w-auto">
            <Link href={nextAction.href}>
              {nextAction.cta} <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </Button>
        </section>
      )}

      {/* 4 Real, Meaningful Student KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="group flex flex-col justify-between gap-3 rounded-2xl border border-border/70 bg-card p-4 studio-card studio-card-hover hover:border-primary/40 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">{s.label}</span>
              <div className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors", s.accentClass)}>
                <s.icon className="size-4" aria-hidden />
              </div>
            </div>
            <div>
              <p className="font-mono text-[26px] font-semibold leading-tight tracking-tight tabular-nums text-foreground">{s.value}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{s.hint}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Weak-Spot Diagnosis Banner (shown at top when student has missed quiz topics) */}
      {globalWeakSpots.length > 0 && (
        <section
          className="space-y-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4 studio-card sm:p-5"
          data-testid="dashboard-weak-spots"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Target className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />
              Chẩn đoán lỗ hổng kiến thức cần ôn ngay
            </h2>
            <span className="text-xs text-muted-foreground">Bấm để mở đúng trang/mục hay làm sai</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {globalWeakSpots.slice(0, 6).map((w, idx) => (
              <Link
                key={`${w.docId}-${w.unitStart}-${idx}`}
                href={`/app/documents/${w.docId}?u=${w.unitStart}&q=${encodeURIComponent(w.snippet)}&tab=quiz`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-card px-3 py-1.5 text-xs transition-colors hover:border-amber-500 hover:bg-amber-500/10"
              >
                <span className="max-w-[200px] truncate font-medium text-foreground">{w.docTitle}</span>
                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                  {shortCiteLabel(w.label, w.unitStart)} · sai {w.missCount} →
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Recent Documents Section */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-semibold tracking-tight text-foreground">Tài liệu gần đây</h2>
          <div className="flex flex-wrap items-center gap-1.5" data-testid="dashboard-domain-shortcuts">
            {existingCategories.map(({ meta, count }) => (
              <Link
                key={meta.id}
                href={`/app/documents?cat=${meta.id}`}
                data-testid={`dashboard-filter-${meta.id}`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border/70 bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                title={`Xem nhanh tài liệu ${meta.label}`}
              >
                <span aria-hidden>{meta.icon}</span>
                <span>{meta.shortLabel}</span>
                <span className="font-mono text-[11px] opacity-75">({count})</span>
              </Link>
            ))}
            <Link
              href="/app/documents"
              className="ml-1 inline-flex min-h-7 items-center rounded-lg px-2 text-xs font-semibold text-primary hover:bg-primary/8 hover:underline"
            >
              Xem tất cả
            </Link>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card py-12 text-center text-sm text-muted-foreground">
            Chưa có tài liệu nào.{" "}
            <Link href="/app/documents" className="font-medium text-primary hover:underline">
              Tải tài liệu đầu tiên
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/75 bg-card studio-card">
            {items.slice(0, 6).map(({ doc: d, classification }) => {
              const qh = d.progress.artifacts?.[QUIZ_HISTORY_KEY] as QuizHistoryArtifact | undefined;
              const ca = d.progress.artifacts?.[CONCEPTS_CACHE_KEY] as ConceptsArtifact | undefined;
              const cStats = ca?.concepts?.length ? computeConceptMastery(ca.concepts) : null;
              const fmt = formatDocKind(d);
              return (
                <li key={d.id}>
                  <Link
                    href={`/app/documents/${d.id}`}
                    className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-muted/40"
                  >
                    <div
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-xl border",
                        fmt.ext === "PDF"
                          ? "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                          : fmt.ext === "PPTX"
                            ? "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-400"
                            : fmt.ext === "MD" || fmt.ext === "TXT"
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "border-primary/25 bg-primary/10 text-primary",
                      )}
                      aria-hidden
                    >
                      {fmt.ext === "PDF" ? (
                        <FileText className="size-4" />
                      ) : fmt.ext === "PPTX" ? (
                        <Presentation className="size-4" />
                      ) : fmt.ext === "MD" || fmt.ext === "TXT" ? (
                        <FileCode2 className="size-4" />
                      ) : (
                        <FileType2 className="size-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                          {d.title}
                        </p>
                        {classification && <CategoryBadge classification={classification} compact />}
                        {cStats && (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/25 bg-primary/8 px-2 py-0.5 font-mono text-[11px] font-medium text-primary">
                            Kiểm chứng {cStats.mastered}/{cStats.total} ý
                          </span>
                        )}
                        {qh && qh.attempts.length > 0 && (
                          <span
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                            data-testid="doc-mastery-badge"
                          >
                            Quiz {qh.masteryPercentage}% ({qh.attempts.length} đề)
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        {fmt.ext} · {d.unitCount} {fmt.unitWord}
                      </p>
                    </div>
                    <StatusBadge status={d.status} />
                    <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
