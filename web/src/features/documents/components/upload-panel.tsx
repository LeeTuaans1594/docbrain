"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  ScanText,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createDocumentAction, markDocumentFailedAction } from "../actions";
import { makeBatches } from "../batching";
import { isBrowserSupported, parseInWorker } from "../parsing/client";
import {
  compressImageToJpegBlob,
  MAX_VISION_PAGES,
  renderScannedPdfPagesToJpegs,
  requestVisionOcr,
} from "../parsing/vision-ocr-client";
import { LIMITS, validateFile, type ParsedUnit } from "../types";

type Phase =
  | { name: "idle" }
  | { name: "reading"; file: string; percent: number }
  | { name: "ocr_running"; file: string; note: string }
  | { name: "scanned_pdf"; file: File; message: string }
  | {
      name: "ocr_review";
      title: string;
      sourceName: string;
      sizeBytes: number;
      units: ParsedUnit[];
      lowConfidence: boolean;
      truncatedNote?: string;
    }
  | { name: "processing"; file: string; percent: number }
  | { name: "done"; file: string; docId: string; units: number; label: string }
  | { name: "error"; message: string };

const MESSAGES: Record<string, string> = {
  unsupported:
    "Chỉ hỗ trợ PDF (.pdf), Word (.docx), PowerPoint (.pptx), Markdown (.md), Văn bản (.txt) và ảnh chụp (.jpg, .png, .webp).",
  too_large: `File quá lớn (tối đa ${LIMITS.maxFileBytes / 1024 / 1024} MB; ảnh/OCR tối đa 3.2 MB tổng).`,
  empty: "File rỗng.",
  old_browser: "Trình duyệt quá cũ để đọc tài liệu. Hãy cập nhật Chrome/Edge/Firefox/Safari bản mới.",
  no_text: "PDF này không có lớp văn bản (PDF scan/ảnh chụp).",
  no_text_detected: "Không đọc rõ chữ trong ảnh/PDF. Hãy thử chụp sáng hơn hoặc dán văn bản trực tiếp.",
  autonomous_mode_no_vision:
    "Bạn đang bật chế độ Cục bộ 0-Token nên AI Vision bị tắt. Hãy chuyển sang Hybrid AI ở Cài đặt hoặc dán văn bản trực tiếp.",
  ocr_cooldown: "Vui lòng đợi vài giây trước khi quét OCR lại để bảo vệ hạn mức miễn phí chung.",
  ocr_timeout: "Quá thời gian đọc ảnh (45s). Hãy thử giảm số ảnh (1–3 ảnh/lần).",
  quota_429: "Hạn mức AI miễn phí tạm quá tải (HTTP 429). Thử lại sau hoặc dán văn bản trực tiếp.",
  too_many_units: `Tài liệu quá dài (tối đa ${LIMITS.maxUnits} trang/mục).`,
  invalid_input: "Dữ liệu tài liệu không hợp lệ.",
  unauthorized: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.",
  network: "Mất kết nối khi đang xử lý. Hãy thử tải lại tài liệu.",
  server_error: "Máy chủ gặp lỗi, hãy thử lại sau.",
};

function stripFileExt(name: string): string {
  return name.replace(/\.(pdf|docx|pptx|md|markdown|txt|jpg|jpeg|png|webp)$/i, "").trim() || "Tài liệu mới";
}

function isImageFile(file: File): boolean {
  return /^image\/(jpeg|png|webp)$/i.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
}

export function UploadPanel() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [dragOver, setDragOver] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteBody, setPasteBody] = useState("");
  const [ocrStartPage, setOcrStartPage] = useState(1);
  const busy = phase.name === "reading" || phase.name === "processing" || phase.name === "ocr_running";

  const fail = useCallback(
    (code: string, extra?: string) => {
      const base = MESSAGES[code] ?? `Có lỗi xảy ra (${code}).`;
      const msg = extra ? `${base} ${extra}` : base;
      setPhase({ name: "error", message: msg });
      toast.error(msg);
      if (code === "unauthorized") router.push("/login");
    },
    [router],
  );

  const ingestUnits = useCallback(
    async (opts: {
      title: string;
      kind: "pdf" | "docx";
      format: "pdf" | "docx" | "pptx" | "md" | "txt";
      sizeBytes: number;
      units: ParsedUnit[];
      sourceName: string;
      examBank?: unknown;
    }) => {
      let docId: string | null = null;
      try {
        setPhase({ name: "processing", file: opts.sourceName, percent: 0 });
        const created = await createDocumentAction({
          title: opts.title,
          kind: opts.kind,
          sourceFormat: opts.format,
          sizeBytes: opts.sizeBytes,
          unitCount: opts.units.length,
        });
        if (!created.ok) return fail(created.error);
        docId = created.data.id;

        const batches = makeBatches(opts.units);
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
                ...(isFinal && opts.examBank ? { examBank: opts.examBank } : {}),
              }),
            });
          } catch {
            throw new Error("network");
          }
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(body.error ?? `http_${res.status}`);
          }
          setPhase({
            name: "processing",
            file: opts.sourceName,
            percent: Math.round(((i + 1) / batches.length) * 100),
          });
        }

        setPhase({
          name: "done",
          file: opts.sourceName,
          docId,
          units: opts.units.length,
          label: opts.format === "pdf" ? "trang" : opts.format === "pptx" ? "slide" : "mục",
        });
        toast.success(`Đã xử lý xong "${opts.title}"`);
        router.refresh();
      } catch (err) {
        console.error("[upload]", err);
        const code = err instanceof Error ? err.message || err.name : "unknown_error";
        if (docId) await markDocumentFailedAction(docId, code).catch(() => undefined);
        fail(code);
        router.refresh();
      }
    },
    [fail, router],
  );

  const runVisionOnImages = useCallback(
    async (files: File[]) => {
      const picked = files.slice(0, MAX_VISION_PAGES);
      if (files.length > MAX_VISION_PAGES) {
        toast.warning(`Mỗi lần quét tối đa ${MAX_VISION_PAGES} ảnh đầu tiên.`);
      }
      try {
        setPhase({
          name: "ocr_running",
          file: `${picked.length} ảnh chụp`,
          note: "Đang nén ảnh và trích xuất chữ bằng AI Vision…",
        });
        const blobs = await Promise.all(picked.map((f) => compressImageToJpegBlob(f)));
        const labels = picked.map((f, idx) => `Trang ${idx + 1}: ${stripFileExt(f.name).slice(0, 32)}`);
        const res = await requestVisionOcr(blobs, labels);
        if (!res.ok) {
          return fail(res.error, res.retryAfterSec ? `(thử lại sau ${res.retryAfterSec}s)` : undefined);
        }
        setPhase({
          name: "ocr_review",
          title: stripFileExt(picked[0]!.name),
          sourceName: `${picked.length} ảnh chụp`,
          sizeBytes: blobs.reduce((s, b) => s + b.size, 0),
          units: res.units,
          lowConfidence: res.lowConfidence,
          truncatedNote:
            files.length > MAX_VISION_PAGES
              ? `Đã quét ${MAX_VISION_PAGES}/${files.length} ảnh đầu — phần còn lại bạn có thể dán thêm bên dưới.`
              : undefined,
        });
      } catch (err) {
        fail(err instanceof Error ? err.message : "ocr_failed");
      }
    },
    [fail],
  );

  const runVisionOnScannedPdf = useCallback(
    async (file: File) => {
      try {
        setPhase({
          name: "ocr_running",
          file: file.name,
          note: `Đang chụp tối đa ${MAX_VISION_PAGES} trang (từ trang ${ocrStartPage}) thành ảnh nén để đọc chữ bằng AI Vision…`,
        });
        const rendered = await renderScannedPdfPagesToJpegs(file, MAX_VISION_PAGES, ocrStartPage);
        const res = await requestVisionOcr(rendered.blobs, rendered.labels);
        if (!res.ok) {
          return fail(res.error, res.retryAfterSec ? `(thử lại sau ${res.retryAfterSec}s)` : undefined);
        }
        setPhase({
          name: "ocr_review",
          title: stripFileExt(file.name),
          sourceName: file.name,
          sizeBytes: file.size,
          units: res.units,
          lowConfidence: res.lowConfidence,
          truncatedNote: rendered.truncated
            ? `Đã trích xuất trang ${rendered.startPage}–${rendered.endPage} / ${rendered.totalPages} trang (giới hạn miễn phí 5 trang/lần). Bạn có thể quét tiếp khoảng trang khác hoặc dán văn bản.`
            : undefined,
        });
      } catch (err) {
        fail(err instanceof Error ? err.message : "ocr_failed");
      }
    },
    [fail, ocrStartPage],
  );

  const handleFile = useCallback(
    async (file: File) => {
      const check = validateFile(file);
      if (!check.ok) return fail(check.error);
      const { kind, format } = check;
      if (!isBrowserSupported()) return fail("old_browser");

      try {
        setPhase({ name: "reading", file: file.name, percent: 0 });
        const parsed = await parseInWorker(file, kind, (done, total) =>
          setPhase({ name: "reading", file: file.name, percent: Math.round((done / total) * 100) }),
        );
        if (parsed.warnings.includes("no_text")) {
          if (format === "pdf") {
            setPhase({
              name: "scanned_pdf",
              file,
              message: "PDF này là dạng ảnh chụp / scan chưa có lớp chữ.",
            });
            return;
          }
          return fail("no_text");
        }
        if (parsed.units.length > LIMITS.maxUnits) return fail("too_many_units");
        if (parsed.warnings.includes("some_pages_empty")) {
          toast.warning("Một số trang không có chữ (có thể là hình ảnh) và sẽ bị bỏ qua.");
        }
        await ingestUnits({
          title: parsed.title,
          kind,
          format,
          sizeBytes: file.size,
          units: parsed.units,
          sourceName: file.name,
          examBank: parsed.examBank,
        });
      } catch (err) {
        fail(err instanceof Error ? err.message : "server_error");
      }
    },
    [fail, ingestUnits],
  );

  const onFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || busy) return;
    const files = Array.from(fileList);
    if (files.every(isImageFile)) {
      void runVisionOnImages(files);
      return;
    }
    void handleFile(files[0]!);
  };

  const loadSampleFile = (name: string, mime: string, content: string) => {
    if (busy) return;
    void handleFile(new File([content], name, { type: mime }));
  };

  const handleConfirmOcr = async () => {
    if (phase.name !== "ocr_review") return;
    const cleanUnits = phase.units
      .map((u, idx) => ({ index: idx + 1, label: u.label, text: u.text.trim() }))
      .filter((u) => u.text.length > 0);
    if (cleanUnits.length === 0) {
      toast.error("Không còn nội dung để lưu.");
      return;
    }
    await ingestUnits({
      title: phase.title.trim() || "Tài liệu quét ảnh",
      kind: "pdf",
      format: "pdf",
      sizeBytes: phase.sizeBytes,
      units: cleanUnits,
      sourceName: phase.sourceName,
    });
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = pasteBody.trim();
    if (content.length < 20) {
      toast.error("Hãy dán ít nhất 20 ký tự nội dung học tập.");
      return;
    }
    const title = pasteTitle.trim() || "Văn bản dán trực tiếp";
    setPasteOpen(false);
    setPasteTitle("");
    setPasteBody("");
    await handleFile(new File([content], `${title}.txt`, { type: "text/plain" }));
  };

  return (
    <div className="space-y-2.5">
      <div
        role="button"
        tabIndex={0}
        aria-label="Chọn hoặc kéo thả tài liệu PDF/DOCX/PPTX/MD/TXT hoặc ảnh chụp"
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
          dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/30",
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
              PDF · Word (.docx) · Slide (.pptx) · MD/TXT · Ảnh chụp (.jpg/.png ≤ 5 ảnh)
            </p>
          </div>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-2xs">
          Chọn tệp
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.pptx,.md,.markdown,.txt,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/markdown,text/plain,image/jpeg,image/png,image/webp"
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
          Thử nhanh:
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
              ].join("\n"),
            )
          }
          className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary disabled:opacity-50"
        >
          + Bài giảng CSDL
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
                "Câu 1: Giao thức nào ở tầng Giao vận đảm bảo truyền dữ liệu tin cậy, có bắt tay 3 bước?",
                "A. UDP",
                "*B. TCP",
                "C. ICMP",
                "D. ARP",
                "",
                "Câu 2: Cổng mặc định của giao thức HTTPS mã hóa TLS là bao nhiêu?",
                "A. 80",
                "B. 21",
                "*C. 443",
                "D. 3306",
              ].join("\n"),
            )
          }
          className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary disabled:opacity-50"
        >
          + Đề cương mẫu
        </button>
        <button
          type="button"
          disabled={busy}
          data-testid="toggle-paste-text"
          onClick={() => setPasteOpen((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary disabled:opacity-50"
        >
          <ClipboardPaste className="size-3" aria-hidden /> Dán văn bản (0 token)
        </button>
      </div>

      {pasteOpen && (
        <form
          onSubmit={(e) => void handlePasteSubmit(e)}
          data-testid="paste-text-form"
          className="space-y-2.5 rounded-2xl border border-primary/25 bg-card p-4 text-xs"
        >
          <input
            type="text"
            id="paste-doc-title"
            name="pasteTitle"
            value={pasteTitle}
            onChange={(e) => setPasteTitle(e.target.value)}
            placeholder="Tên tài liệu (ví dụ: Đề cương giữa kỳ Mạng máy tính)"
            className="h-9 w-full rounded-xl border border-input bg-background px-3 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <textarea
            id="paste-doc-body"
            name="pasteBody"
            rows={5}
            required
            value={pasteBody}
            onChange={(e) => setPasteBody(e.target.value)}
            placeholder="Dán nội dung giáo trình, ghi chú hoặc câu hỏi ôn tập vào đây…"
            className="w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="xs" onClick={() => setPasteOpen(false)}>
              Đóng
            </Button>
            <Button type="submit" size="xs" disabled={busy}>
              Nạp tài liệu ngay
            </Button>
          </div>
        </form>
      )}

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

        {phase.name === "ocr_running" && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-primary/25 bg-primary/[0.06] p-4 text-xs text-foreground">
            <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />
            <span>
              <b>{phase.file}:</b> {phase.note}
            </span>
          </div>
        )}

        {phase.name === "scanned_pdf" && (
          <div
            data-testid="scanned-pdf-escape-hatch"
            className="space-y-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs"
          >
            <div className="flex items-start gap-2 text-amber-950 dark:text-amber-200">
              <ImagePlus className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div className="space-y-0.5">
                <p className="font-semibold">{phase.message}</p>
                <p className="text-muted-foreground">
                  Bạn có thể quét chữ miễn phí tối đa <b>5 trang đầu</b> bằng AI Vision (nén ảnh trên trình duyệt, không
                  cần cài WASM nặng) hoặc dán văn bản trực tiếp.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-card px-2.5 py-1 text-xs text-foreground">
                <span>Từ trang:</span>
                <input
                  id="ocr-start-page"
                  name="ocrStartPage"
                  type="number"
                  min={1}
                  max={600}
                  value={ocrStartPage}
                  onChange={(e) => setOcrStartPage(Math.max(1, Number(e.target.value) || 1))}
                  className="h-6 w-14 rounded-md bg-muted px-1.5 text-center font-mono text-xs font-semibold outline-none focus:ring-1 focus:ring-primary"
                />
              </label>
              <Button
                type="button"
                size="sm"
                data-testid="run-vision-ocr-btn"
                onClick={() => void runVisionOnScannedPdf(phase.file)}
                className="gap-1.5"
              >
                <ScanText className="size-3.5" aria-hidden /> Quét 5 trang (AI Vision)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setPasteTitle(stripFileExt(phase.file.name));
                  setPasteOpen(true);
                  setPhase({ name: "idle" });
                }}
              >
                <ClipboardPaste className="size-3.5" aria-hidden /> Dán văn bản (0 token)
              </Button>
            </div>
          </div>
        )}

        {phase.name === "ocr_review" && (
          <div
            data-testid="ocr-editable-preview"
            className="space-y-3 rounded-2xl border border-primary/30 bg-card p-4 text-xs"
          >
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                Kiểm tra nhanh chữ vừa trích xuất trước khi lưu
              </p>
              <p className="text-muted-foreground">
                Công thức, bảng biểu, dấu tiếng Việt hoặc chữ viết tay có thể bị đọc lệch — hãy sửa nhanh nếu thấy chỗ
                chưa chuẩn rồi bấm <b>Xác nhận &amp; Lưu tài liệu</b>.
              </p>
              {(phase.lowConfidence || phase.truncatedNote) && (
                <p className="flex items-start gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-amber-950 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>
                    {phase.lowConfidence
                      ? "Một số vùng chữ hơi mờ hoặc có ký hiệu [Không đọc rõ] — vui lòng đối chiếu ảnh gốc. "
                      : ""}
                    {phase.truncatedNote ?? ""}
                  </span>
                </p>
              )}
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {phase.units.map((u, idx) => (
                <label key={u.index} className="block space-y-1">
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground">{u.label}</span>
                  <textarea
                    rows={4}
                    value={u.text}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPhase((prev) =>
                        prev.name === "ocr_review"
                          ? {
                              ...prev,
                              units: prev.units.map((it, i) => (i === idx ? { ...it, text: val } : it)),
                            }
                          : prev,
                      );
                    }}
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setPhase({ name: "idle" })}>
                Hủy
              </Button>
              <Button type="button" size="sm" data-testid="ocr-confirm-save-btn" onClick={() => void handleConfirmOcr()}>
                Xác nhận &amp; Lưu tài liệu
              </Button>
            </div>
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
