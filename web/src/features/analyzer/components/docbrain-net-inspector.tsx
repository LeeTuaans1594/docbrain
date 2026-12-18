"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Cpu, ShieldCheck, Sparkles, X } from "lucide-react";
import type { DocArchetypeSlug, DocBrainNetDiagnosticReport } from "../docbrain-net";
import { cn } from "@/lib/utils";

const ARCHETYPE_STRATEGY_VI: Record<DocArchetypeSlug, string> = {
  exam_questions:
    "Tự động bật Giải đề 3 tầng, Bảng chân lý đáp án đồng nhất 6 công cụ & Cẩm nang phủ 100% câu hỏi.",
  textbook_monograph:
    "Ưu tiên trích xuất hệ thống khái niệm cốt lõi, định lý nền tảng và thẻ nhớ ôn tập dài hạn SM-2.",
  lecture_slides:
    "Liên kết các gạch đầu dòng rời rạc giữa các Slide thành mạch kiến thức hoàn chỉnh kèm ví dụ.",
  stem_technical:
    "Bảo toàn nghiêm ngặt ký hiệu công thức toán, độ phức tạp thuật toán, đoạn mã nguồn và điều kiện biên.",
  policy_handbook:
    "Chuyển hóa quy chế/văn bản thành Checklist các bước thực hiện tuần tự, mốc thời hạn và hồ sơ cần nộp.",
  study_notes:
    "Hệ thống hóa nhanh ghi chú cá nhân thành sơ đồ tư duy và bộ câu hỏi tự kiểm tra lỗ hổng kiến thức.",
};

interface Props {
  documentId: string;
  report: DocBrainNetDiagnosticReport;
}

export function DocBrainNetInspector({ documentId, report }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="docbrain-net-trigger"
        title="Xem chẩn đoán tài liệu trực tiếp bởi mạng nơ-ron đa nhiệm DocBrain-Net (0 token)"
        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/30 bg-primary/10 px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/18"
      >
        <Cpu className="size-3.5 shrink-0" aria-hidden />
        <span>DocBrain-Net</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="docbrain-net-dialog-title"
          data-testid="docbrain-net-modal"
          onClick={() => setOpen(false)}
        >
          <div
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xl sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="docbrain-net-dialog-title"
                    className="flex items-center gap-1.5 text-base font-bold tracking-tight text-foreground"
                  >
                    <Cpu className="size-4.5 shrink-0 text-primary" aria-hidden />
                    <span>Chẩn đoán AI: {report.modelName}</span>
                  </h2>
                  <span
                    data-testid="docbrain-net-latency-badge"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
                  >
                    Int8 Neural · {report.inferenceMs}ms · 0 Token
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Mạng nơ-ron đa nhiệm tự huấn luyện phân tích đồng thời chuyên ngành, cấu trúc học liệu và vai trò sư phạm từng câu.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng bảng chẩn đoán AI"
                title="Đóng (Esc)"
                data-testid="docbrain-net-close"
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border/80 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            {/* Level 1: Macro Multi-Task Heads (Domain + OOD & Structural Archetype) */}
            <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-2.5 rounded-xl border border-border/80 bg-background/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Nhánh 1A · Chuyên ngành &amp; Lọc nhiễu OOD
                  </span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="size-3.5" aria-hidden />
                    H={report.entropy.toFixed(2)}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {report.topDomains.map((d, idx) => (
                    <div key={d.slug} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={cn("truncate", idx === 0 ? "font-semibold text-foreground" : "text-muted-foreground")}>
                          {d.icon} {d.label}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-foreground">
                          {d.pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full", idx === 0 ? "bg-primary" : "bg-muted-foreground/45")}
                          style={{ width: `${Math.max(3, Math.min(100, d.pct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-between space-y-2.5 rounded-xl border border-border/80 bg-background/70 p-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Nhánh 1B · Thể loại Cấu trúc Học liệu
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-primary">
                      {report.archetypeConfidencePct.toFixed(1)}%
                    </span>
                  </div>
                  <p className="text-sm font-bold text-foreground" data-testid="docbrain-net-archetype">
                    {report.archetypeLabelVi}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {ARCHETYPE_STRATEGY_VI[report.archetypeSlug]}
                  </p>
                </div>

                <div className="flex items-center justify-between rounded-lg bg-muted/60 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                  <span>Tỷ lệ lọc câu xã giao / trình bày:</span>
                  <span className="font-mono font-semibold text-foreground">{report.boilerplateRatioPct}%</span>
                </div>
              </div>
            </div>

            {/* Level 2: Micro Pedagogical Sentence Salience Breakdown */}
            <div className="mt-3.5 space-y-2.5 rounded-xl border border-border/80 bg-background/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Tầng 2 · Phân bố 6 Vai trò Câu Sư phạm ({report.totalSentencesScanned} câu đại diện)
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Nén giữ điều luật &amp; công thức cuối trang
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {report.roleCounts.map((rc) => (
                  <div
                    key={rc.role}
                    className="flex min-w-0 items-center justify-between gap-1.5 rounded-lg border border-border/60 bg-card px-2.5 py-1.5 text-xs"
                  >
                    <span className="min-w-0 truncate text-muted-foreground" title={rc.label}>
                      {rc.label}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-foreground">
                      {rc.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Extracted High-Salience Rules/Traps with 1-Click Jump to Reader */}
            {report.topHighlights.length > 0 && (
              <div className="mt-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Sparkles className="size-3.5 text-primary" aria-hidden />
                  <span>Top câu trọng tâm điểm cao nhất (bấm để mở đối chiếu trên khung đọc)</span>
                </div>
                <div className="space-y-2">
                  {report.topHighlights.map((item, idx) => (
                    <Link
                      key={`${item.unitIndex}-${idx}`}
                      href={`/app/documents/${documentId}?u=${item.unitIndex}&q=${encodeURIComponent(item.text.slice(0, 88))}`}
                      onClick={() => setOpen(false)}
                      data-testid={`docbrain-net-highlight-${idx}`}
                      className="group block rounded-xl border border-border/80 bg-background/70 p-3 transition-colors hover:border-primary/45 hover:bg-primary/[0.04]"
                    >
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center rounded-md bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          {item.roleLabelVi}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-muted-foreground group-hover:text-primary">
                          [{item.unitLabel}] · Điểm {item.utilityScore.toFixed(2)}
                          <ArrowUpRight className="size-3" aria-hidden />
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-foreground">{item.text}</p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
