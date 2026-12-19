"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Sparkles, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createDocumentAction, markDocumentFailedAction } from "../actions";
import { makeBatches } from "../batching";
import { isBrowserSupported, parseInWorker } from "../parsing/client";
import { LIMITS, validateFile } from "../types";

type Phase =
  | { name: "idle" }
  | { name: "reading"; file: string; percent: number }
  | { name: "processing"; file: string; percent: number }
  | { name: "done"; file: string; docId: string; units: number; label: string }
  | { name: "error"; message: string };

const MESSAGES: Record<string, string> = {
  unsupported: "Chỉ hỗ trợ file PDF (.pdf), Word (.docx), PowerPoint (.pptx), Markdown (.md) và Văn bản (.txt).",
  too_large: `File quá lớn (tối đa ${LIMITS.maxFileBytes / 1024 / 1024} MB).`,
  empty: "File rỗng.",
  old_browser: "Trình duyệt quá cũ để đọc tài liệu. Hãy cập nhật Chrome/Edge/Firefox/Safari bản mới.",
  no_text:
    "Không tìm thấy chữ trong tài liệu (có thể là PDF scan/ảnh chụp). Hiện DocBrain chỉ hỗ trợ PDF có chữ.",
  too_many_units: `Tài liệu quá dài (tối đa ${LIMITS.maxUnits} trang/mục).`,
  invalid_input: "Dữ liệu tài liệu không hợp lệ.",
  unauthorized: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.",
  network: "Mất kết nối khi đang xử lý. Hãy thử tải lại tài liệu.",
  server_error: "Máy chủ gặp lỗi, hãy thử lại sau.",
};

export function UploadPanel() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [dragOver, setDragOver] = useState(false);
  const busy = phase.name === "reading" || phase.name === "processing";

  const handleFile = useCallback(
    async (file: File) => {
      const fail = (code: string) => {
        setPhase({ name: "error", message: MESSAGES[code] ?? `Có lỗi xảy ra (${code}).` });
        toast.error(MESSAGES[code] ?? "Có lỗi xảy ra");
        if (code === "unauthorized") router.push("/login");
      };
      const check = validateFile(file);
      if (!check.ok) return fail(check.error);
      const { kind, format } = check;
      if (!isBrowserSupported()) return fail("old_browser");

      let docId: string | null = null;
      try {
        setPhase({ name: "reading", file: file.name, percent: 0 });
        const parsed = await parseInWorker(file, kind, (done, total) =>
          setPhase({ name: "reading", file: file.name, percent: Math.round((done / total) * 100) }),
        );
        if (parsed.warnings.includes("no_text")) return fail("no_text");
        if (parsed.units.length > LIMITS.maxUnits) return fail("too_many_units");
        if (parsed.warnings.includes("some_pages_empty")) {
          toast.warning("Một số trang không có chữ (có thể là hình ảnh) và sẽ bị bỏ qua.");
        }

        setPhase({ name: "processing", file: file.name, percent: 0 });
        const created = await createDocumentAction({
          title: parsed.title,
          kind,
          sourceFormat: format,
          sizeBytes: file.size,
          unitCount: parsed.units.length,
        });
        if (!created.ok) return fail(created.error);
        docId = created.data.id;

        const batches = makeBatches(parsed.units);
        for (let i = 0; i < batches.length; i++) {
          const isFinal = i === batches.length - 1;
          let res: Response;
          try {
            res = await fetch(`/api/documents/${docId}/batches`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                units: batches[i],
                final: isFinal,
                ...(isFinal && parsed.examBank ? { examBank: parsed.examBank } : {}),
              }),
            });
          } catch {
            throw new Error("network");
          }
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(body.error ?? `http_${res.status}`);
          }
          setPhase({ name: "processing", file: file.name, percent: Math.round(((i + 1) / batches.length) * 100) });
        }

        setPhase({
          name: "done",
          file: file.name,
          docId,
          units: parsed.units.length,
          label: format === "pdf" ? "trang" : format === "pptx" ? "slide" : "mục",
        });
        toast.success(`Đã xử lý xong "${parsed.title}"`);
        router.refresh();
      } catch (err) {
        console.error("[upload]", err);
        const code = err instanceof Error ? err.message || err.name : "unknown_error";
        if (docId) await markDocumentFailedAction(docId, code).catch(() => undefined); // don't leave it stuck
        fail(code);
        router.refresh();
      }
    },
    [router],
  );

  const onFiles = (files: FileList | null) => {
    const f = files?.[0];
    if (f && !busy) void handleFile(f);
  };

  const loadSampleFile = (name: string, mime: string, content: string) => {
    if (busy) return;
    const f = new File([content], name, { type: mime });
    void handleFile(f);
  };

  return (
    <div className="space-y-2.5">
      <div
        role="button"
        tabIndex={0}
        aria-label="Chọn hoặc kéo thả tài liệu PDF/DOCX/PPTX/MD/TXT"
        data-testid="dropzone"
        onClick={() => !busy && inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed bg-card px-4 py-3.5 transition-colors sm:px-5",
          dragOver
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-muted/30",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UploadCloud className="size-5" aria-hidden />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              Kéo thả tài liệu vào đây hoặc bấm để tải lên
            </p>
            <p className="truncate text-xs text-muted-foreground">
              PDF (.pdf) · Word (.docx) · PowerPoint (.pptx) · Markdown (.md) · Text (.txt) — tối đa 50 MB
            </p>
          </div>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-2xs">
          Chọn tệp
        </span>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx,.pptx,.md,.markdown,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/markdown,text/plain"
          className="hidden"
          data-testid="file-input"
          onChange={(e) => {
            onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
          <Sparkles className="size-3.5 text-primary" aria-hidden />
          Chưa có sẵn file trên máy? Nạp thử nhanh:
        </span>
        <button
          type="button"
          disabled={busy}
          data-testid="sample-upload-csdl"
          onClick={() =>
            loadSampleFile(
              "Bài giảng Hệ quản trị Cơ sở dữ liệu (Mẫu).md",
              "text/markdown",
              [
                "# Chương 1: Mô hình Quan hệ & Phụ thuộc Hàm",
                "Một quan hệ đạt dạng chuẩn 3NF khi đã đạt 2NF và mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính.",
                "Lưu ý dễ nhầm khi thi: Dạng chuẩn BCNF chặt hơn 3NF vì yêu cầu mọi vế trái của phụ thuộc hàm không tầm thường đều phải là siêu khóa.",
                "",
                "# Chương 2: Chỉ mục B+ Tree & Giao dịch ACID",
                "Chỉ mục B+ Tree lưu khóa ở nút lá liên kết đôi giúp truy vấn theo khoảng đạt độ phức tạp O(log N).",
                "Bốn tính chất giao dịch ACID gồm: Tính nguyên tử (Atomicity), Nhất quán (Consistency), Cô lập (Isolation) và Bền vững (Durability).",
                "",
                "# Chương 3: Phòng chống SQL Injection",
                "Luôn sử dụng truy vấn tham số hóa Prepared Statements thay vì nối chuỗi trực tiếp dữ liệu người dùng vào câu lệnh SQL.",
              ].join("\n"),
            )
          }
          className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary disabled:opacity-50"
        >
          + Bài giảng Cơ sở dữ liệu
        </button>
        <button
          type="button"
          disabled={busy}
          data-testid="sample-upload-exam"
          onClick={() =>
            loadSampleFile(
              "Đề cương Trắc nghiệm Mạng máy tính (Mẫu).txt",
              "text/plain",
              [
                "CHƯƠNG 1. GIAO THỨC MẠNG MÁY TÍNH & AN TOÀN THÔNG TIN",
                "",
                "Câu 1: Giao thức nào ở tầng Giao vận (Transport Layer) đảm bảo truyền dữ liệu tin cậy, có bắt tay 3 bước?",
                "A. UDP",
                "*B. TCP",
                "C. ICMP",
                "D. ARP",
                "",
                "Câu 2: Cổng mặc định (default port) của giao thức HTTPS mã hóa TLS là bao nhiêu?",
                "A. 80",
                "B. 21",
                "*C. 443",
                "D. 3306",
                "",
                "Câu 3: Theo Luật An ninh mạng, hành vi nào sau đây bị nghiêm cấm tuyệt đối trên không gian mạng?",
                "*A. Phát tán mã độc xâm nhập trái phép hệ thống thông tin quan trọng quốc gia",
                "B. Sao lưu dữ liệu định kỳ",
                "C. Cập nhật bản vá bảo mật máy chủ",
                "D. Xác thực đa yếu tố",
              ].join("\n"),
            )
          }
          className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary disabled:opacity-50"
        >
          + Đề cương Trắc nghiệm mẫu
        </button>
      </div>

      <div aria-live="polite" data-testid="upload-status">
        {(phase.name === "reading" || phase.name === "processing") && (
          <div className="space-y-2 rounded-2xl border border-border/70 bg-card p-4">
            <p className="flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
              {phase.name === "reading" ? "Đang đọc" : "Đang phân tích & tạo chỉ mục"}{" "}
              <b className="truncate">{phase.file}</b> — <span className="font-mono">{phase.percent}%</span>
            </p>
            <Progress value={phase.percent} />
          </div>
        )}
        {phase.name === "done" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/8 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden />
              Xong <b>{phase.file}</b> ({phase.units} {phase.label}).
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href={`/app/documents/${phase.docId}`}>Mở tài liệu</Link>
            </Button>
          </div>
        )}
        {phase.name === "error" && (
          <p
            className="flex items-center gap-2 rounded-2xl border border-destructive/25 bg-destructive/8 px-4 py-3 text-sm text-destructive"
            role="alert"
          >
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {phase.message}
          </p>
        )}
      </div>
    </div>
  );
}

