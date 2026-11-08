"use client";

import { cn } from "@/lib/utils";
import type { NliLabel, NliVerdict } from "@/server/ports/nli";

const META: Record<
  NliLabel,
  { icon: string; text: string; tooltip: string; className: string }
> = {
  entailment: {
    icon: "✅",
    text: "Có trong bài",
    tooltip: "Mô hình NLI xác nhận nội dung này khớp với đoạn tài liệu trích dẫn.",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  neutral: {
    icon: "⚠️",
    text: "Chưa đủ căn cứ",
    tooltip: "Đoạn trích dẫn chưa đủ thông tin để khẳng định hoàn toàn câu này.",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  contradiction: {
    icon: "❌",
    text: "Mâu thuẫn",
    tooltip: "Cảnh báo: Nội dung này có dấu hiệu mâu thuẫn với trang tài liệu gốc!",
    className: "border-red-200 bg-red-50 text-red-800",
  },
  unverified: {
    icon: "⏳",
    text: "Chưa kiểm chứng",
    tooltip: "Dịch vụ kiểm chứng NLI đang bận hoặc khởi động; bạn vẫn có thể bấm trích dẫn để tự đối chiếu.",
    className: "border-border bg-muted text-muted-foreground",
  },
};

/** F07: Trustworthiness badge (✅/⚠️/❌/⏳) with confidence percentage. */
export function NliBadge({
  verdict,
  className,
}: {
  verdict?: NliVerdict;
  className?: string;
}) {
  const v: NliVerdict = verdict ?? { label: "unverified", confidence: 0 };
  const meta = META[v.label];
  const pct = v.label !== "unverified" && v.confidence > 0 ? `${Math.round(v.confidence * 100)}%` : null;

  return (
    <span
      data-testid="nli-badge"
      data-nli-label={v.label}
      title={meta.tooltip}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none",
        meta.className,
        className,
      )}
    >
      <span aria-hidden>{meta.icon}</span>
      <span>{meta.text}</span>
      {pct && <span className="opacity-80">({pct})</span>}
    </span>
  );
}

