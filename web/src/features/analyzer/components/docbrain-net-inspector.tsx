"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Cpu, ShieldCheck, Sparkles, X } from "lucide-react";
import type { DocArchetypeSlug, DocBrainNetDiagnosticReport } from "../docbrain-net";
import { cn } from "@/lib/utils";

const ARCHETYPE_STRATEGY_VI: Record<DocArchetypeSlug, string> = {
  exam_questions:
    "Tự động bật Giải đề 3 tầng, đồng bộ đáp án chuẩn sang mọi công cụ và tạo Trọng tâm phủ 100% câu hỏi.",
  textbook_monograph:
    "Ưu tiên rút trích khái niệm nền tảng, định lý chính và bộ thẻ nhớ ôn tập dài hạn.",
  lecture_slides:
    "Tự động khử dòng tiêu đề lặp ở chân slide và kết nối các gạch đầu dòng rời rạc thành mạch bài giảng hoàn chỉnh.",
  stem_technical:
    "Giữ nguyên ký hiệu công thức toán, độ phức tạp thuật toán, đoạn mã nguồn và điều kiện áp dụng.",
  policy_handbook:
    "Chuyển quy chế/hướng dẫn thành danh sách bước thực hiện tuần tự, mốc thời hạn và hồ sơ cần chuẩn bị.",
  study_notes:
    "Hệ thống hóa nhanh ghi chú cá nhân thành sơ đồ tư duy và câu hỏi tự kiểm tra lỗ hổng.",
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
        title="Xem kết quả phân tích cấu trúc & lọc câu trọng tâm bằng mô hình Học máy cục bộ"
        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/30 bg-primary/10 px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/18"
      >
        <Cpu className="size-3.5 shrink-0" aria-hidden />
        <span>Phân tích AI</span>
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
            <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="docbrain-net-dialog-title"
                    className="flex items-center gap-1.5 text-base font-bold tracking-tight text-foreground"
                  >
                    <Cpu className="size-4.5 shrink-0 text-primary" aria-hidden />
                    <span>Phân tích Cấu trúc &amp; Lọc Trọng tâm Học liệu</span>
                  </h2>
                  <span
                    data-testid="docbrain-net-latency-badge"
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
                  >
                    ~{report.perSentenceMs}ms/câu · {report.inferenceMs}ms toàn bài · 0 Token
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Mô hình Học máy tự huấn luyện giúp nhận diện đúng dạng tài liệu và lọc bỏ nội dung rườm rà trước khi ôn tập.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng bảng phân tích tài liệu"
                title="Đóng (Esc)"
                data-testid="docbrain-net-close"
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border/80 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-2.5 rounded-xl border border-border/80 bg-background/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">Nhóm môn học nhận diện</span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="size-3.5" aria-hidden />
                    {report.isOodNoise ? "Ngoài luồng học tập" : "Học liệu hợp lệ"}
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
                    <span className="text-xs font-semibold text-muted-foreground">Dạng học liệu &amp; Chiến lược ôn</span>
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
                  <span>Đã lọc nội dung phụ / tiêu đề lặp:</span>
                  <span className="font-mono font-semibold text-foreground">{report.boilerplateRatioPct}%</span>
                </div>
              </div>
            </div>

            <div className="mt-3.5 space-y-2.5 rounded-xl border border-border/80 bg-background/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Phân loại câu trọng tâm ({report.totalSentencesScanned} câu đại diện)
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Giữ nguyên quy tắc &amp; công thức ở cuối chương dài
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

            {report.topHighlights.length > 0 && (
              <div className="mt-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Sparkles className="size-3.5 text-primary" aria-hidden />
                  <span>Câu trọng tâm nổi bật (bấm để mở đúng trang trên khung đọc)</span>
                </div>
                <div className="space-y-2">
                  {report.topHighlights.map((item, idx) => (
                    <Link
                      key={`${item.unitIndex}-${idx}`}
                      href={`/app/documents/${documentId}?u=${item.unitIndex}&q=${encodeURIComponent(item.text.slice(0, 80))}`}
                      onClick={() => setOpen(false)}
                      className="group block rounded-xl border border-border/80 bg-background/80 p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                        <span className="rounded-md bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                          {item.roleLabelVi}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-muted-foreground group-hover:text-primary">
                          {item.unitLabel} <ArrowUpRight className="size-3" aria-hidden />
                        </span>
                      </div>
                      <p className="line-clamp-2 text-xs leading-relaxed text-foreground">{item.text}</p>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <details className="mt-3.5 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground/85">
                Thông tin mô hình Học máy cục bộ (dành cho kiểm định kỹ thuật)
              </summary>
              <p className="mt-1.5 leading-relaxed">
                Mô hình: <b>{report.modelName} ({report.version})</b> — huấn luyện bằng{" "}
                <code>scikit-learn</code> (<code>TfidfVectorizer</code> unigram/bigram + đặc trưng cấu trúc trang +{" "}
                <code>LogisticRegression L2</code>), suy luận trực tiếp trên trình duyệt/server với 0 Token API.
              </p>
            </details>
          </div>
        </div>
      )}
    </>
  );
}
