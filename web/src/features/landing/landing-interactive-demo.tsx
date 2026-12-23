"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Cpu, Sparkles } from "lucide-react";
import { diagnoseDocumentWithDocBrainNet } from "@/features/analyzer/docbrain-net";
import type { ParsedUnit } from "@/features/documents/types";
import { cn } from "@/lib/utils";

interface DemoPreset {
  id: string;
  tabLabel: string;
  title: string;
  units: ParsedUnit[];
}

const PRESETS: DemoPreset[] = [
  {
    id: "slides",
    tabLabel: "Slide",
    title: "Bài giảng Hệ quản trị Cơ sở dữ liệu.pptx",
    units: [
      {
        index: 1,
        label: "Slide 1: Chuẩn hóa lược đồ quan hệ",
        text: "Chào mừng các bạn sinh viên đến với tài liệu lưu hành nội bộ học kỳ này.\nTheo quy tắc thiết kế lược đồ 3NF, một quan hệ đạt chuẩn 3NF khi đã đạt 2NF và mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính.\nLưu ý dễ nhầm khi thi: Dạng chuẩn BCNF yêu cầu mọi vế trái của phụ thuộc hàm không tầm thường đều phải là siêu khóa.",
      },
      {
        index: 2,
        label: "Slide 2: Chỉ mục B+ Tree & Giao dịch ACID",
        text: "Chỉ mục cây B+ Tree lưu toàn bộ khóa dữ liệu ở tầng lá liên kết đôi, giúp truy vấn theo khoảng đạt độ phức tạp O(log N).\nBốn tính chất ACID đảm bảo giao dịch cơ sở dữ liệu toàn vẹn ngay cả khi mất điện đột ngột.",
      },
      {
        index: 3,
        label: "Slide 3: Bảo mật truy vấn SQL",
        text: "Tuyệt đối không nối chuỗi trực tiếp dữ liệu người dùng vào câu lệnh SQL; bắt buộc sử dụng truy vấn tham số hóa Prepared Statements để chặn lỗi SQL Injection.",
      },
    ],
  },
  {
    id: "exam",
    tabLabel: "Đề cương",
    title: "Đề cương Ôn tập Pháp luật & An ninh mạng.docx",
    units: [
      {
        index: 1,
        label: "Mục 1: Trắc nghiệm ôn tập",
        text: "Trang in thử nghiệm phục vụ thảo luận nội bộ bản quyền bộ môn.\nCâu 1: Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ bao nhiêu tuổi trở lên bị xử phạt về mọi vi phạm hành chính?\nA. 14 tuổi\nB. 16 tuổi\nC. 18 tuổi\nD. 20 tuổi\nLưu ý quan trọng: Người từ đủ 14 tuổi đến dưới 16 tuổi chỉ bị xử phạt hành chính đối với hành vi thực hiện do cố ý.\nCâu 2: Theo Điều 8 Luật An ninh mạng, nghiêm cấm tuyệt đối hành vi phát tán mã độc xâm nhập hệ thống thông tin quan trọng quốc gia.",
      },
    ],
  },
  {
    id: "custom",
    tabLabel: "Dán thử",
    title: "Văn bản học tập tự chọn",
    units: [],
  },
];

export function LandingInteractiveDemo() {
  const [activeId, setActiveId] = useState<string>("slides");
  const [interacted, setInteracted] = useState(false);
  const [customText, setCustomText] = useState(
    "Chương 2: Hồi quy tuyến tính & Hàm mất mát.\nLời nói đầu cảm ơn bạn đọc đã theo dõi trang in nội bộ.\nSai số bình phương trung bình MSE = 1/n * sum((y - y_hat)^2) được dùng làm hàm mất mát để đo độ lệch dự đoán.\nLưu ý: Khi hệ số điều chuẩn L2 quá lớn, mô hình có nguy cơ bị underfitting.",
  );

  const activeUnits = useMemo<ParsedUnit[]>(() => {
    if (activeId === "custom") {
      const trimmed = customText.trim() || "Nhập đoạn bài giảng hoặc câu hỏi trắc nghiệm để thử phân tích.";
      return [{ index: 1, label: "Đoạn văn dùng thử", text: trimmed }];
    }
    return PRESETS.find((p) => p.id === activeId)?.units ?? PRESETS[0]!.units;
  }, [activeId, customText]);

  const activeTitle =
    activeId === "custom" ? "Tài liệu dùng thử trực tiếp" : (PRESETS.find((p) => p.id === activeId)?.title ?? "");

  const report = useMemo(() => diagnoseDocumentWithDocBrainNet(activeTitle, activeUnits), [activeTitle, activeUnits]);

  return (
    <div
      data-testid="landing-interactive-demo"
      className="overflow-hidden rounded-2xl border border-border/80 bg-card studio-card lg:col-span-6"
      aria-label="Khung dùng thử phân tích tài liệu trực tiếp không cần đăng nhập"
    >
      <div className="flex items-center justify-between gap-2 overflow-x-auto border-b border-border/70 bg-muted/45 px-3.5 py-2.5 text-xs">
        <div className="flex shrink-0 items-center gap-1" role="tablist" aria-label="Chọn mẫu tài liệu dùng thử">
          {PRESETS.map((p) => {
            const active = p.id === activeId;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`landing-demo-tab-${p.id}`}
                onClick={() => {
                  setInteracted(true);
                  setActiveId(p.id);
                }}
                className={cn(
                  "min-h-7 cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors",
                  active
                    ? "bg-card text-primary shadow-2xs ring-1 ring-border/80"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {p.tabLabel}
              </button>
            );
          })}
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
          <Cpu className="size-3" aria-hidden />
          {interacted ? `${report.inferenceMs}ms` : "<2ms"} · 0 Token
        </span>
      </div>

      <div className="space-y-3.5 p-4 sm:p-5">
        {activeId === "custom" ? (
          <div className="space-y-1.5">
            <label htmlFor="landing-custom-sample" className="block text-xs font-medium text-muted-foreground">
              Dán thử một đoạn Slide, Đề cương hoặc Giáo trình bất kỳ:
            </label>
            <textarea
              id="landing-custom-sample"
              name="landingCustomSample"
              rows={4}
              value={customText}
              onChange={(e) => {
                setInteracted(true);
                setCustomText(e.target.value);
              }}
              className="w-full rounded-xl border border-input bg-background p-2.5 text-xs leading-relaxed text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Dán nội dung bài học vào đây..."
            />
          </div>
        ) : (
          <div className="rounded-xl border border-border/70 bg-background/70 p-3 text-xs">
            <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="truncate font-semibold text-foreground">{activeTitle}</span>
              <span className="shrink-0 font-mono text-primary">{activeUnits[0]?.label}</span>
            </div>
            <p className="line-clamp-3 leading-relaxed text-muted-foreground">{activeUnits[0]?.text}</p>
          </div>
        )}

        <div className="grid items-stretch gap-2.5 sm:grid-cols-3">
          <div className="min-w-0 rounded-xl border border-border/70 bg-muted/30 p-2.5 text-xs">
            <span className="block truncate text-[11px] text-muted-foreground">Môn học nhận diện</span>
            <span className="mt-0.5 block truncate font-semibold text-foreground" data-testid="landing-demo-domain">
              {report.domainIcon} {report.domainLabelVi}
            </span>
          </div>
          <div className="min-w-0 rounded-xl border border-border/70 bg-muted/30 p-2.5 text-xs">
            <span className="block truncate text-[11px] text-muted-foreground">Chiến lược tự chọn</span>
            <span className="mt-0.5 block truncate font-semibold text-primary" data-testid="landing-demo-archetype">
              {report.archetypeLabelVi}
            </span>
          </div>
          <div className="min-w-0 rounded-xl border border-border/70 bg-muted/30 p-2.5 text-xs">
            <span className="block truncate text-[11px] text-muted-foreground">Lọc nội dung rườm rà</span>
            <span className="mt-0.5 inline-flex max-w-full items-center gap-1 font-mono font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">Lọc {report.boilerplateRatioPct}% nhiễu</span>
            </span>
          </div>
        </div>

        {report.topHighlights.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-primary/20 bg-primary/[0.04] p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-primary">
              <Sparkles className="size-3.5 shrink-0" aria-hidden />
              <span>Ý cốt lõi được mô hình Học máy giữ lại để ôn thi:</span>
            </div>
            <ul className="space-y-1.5">
              {report.topHighlights.slice(0, 2).map((h, i) => (
                <li key={i} className="flex items-start justify-between gap-2 text-foreground/90">
                  <span className="line-clamp-2 leading-relaxed">• {h.text}</span>
                  <span className="shrink-0 whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-primary">
                    {h.unitLabel.split(":")[0]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
          <span className="text-[11px] text-muted-foreground">
            Tải trọn file lên để Giải đề 3 tầng, tạo Thẻ nhớ &amp; Hỏi đáp trích dẫn trang.
          </span>
          <Link
            href="/signup"
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary hover:underline"
          >
            Mở không gian học <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}

