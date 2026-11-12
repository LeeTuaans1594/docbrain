"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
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
      const kind = check.kind;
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
          sizeBytes: file.size,
          unitCount: parsed.units.length,
        });
        if (!created.ok) return fail(created.error);
        docId = created.data.id;

        const batches = makeBatches(parsed.units);
        for (let i = 0; i < batches.length; i++) {
          let res: Response;
          try {
            res = await fetch(`/api/documents/${docId}/batches`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ units: batches[i], final: i === batches.length - 1 }),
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
          label: kind === "pdf" ? "trang" : "mục",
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

  return (
    <Card>
      <CardContent className="space-y-4 py-4">
        <div
          role="button"
          tabIndex={0}
          aria-label="Chọn hoặc kéo thả tài liệu PDF/DOCX"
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
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center transition-colors",
            dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/60",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <UploadCloud className="size-10 text-primary" aria-hidden />
          <p className="font-medium">Kéo thả file vào đây hoặc bấm để chọn</p>
          <p className="text-xs text-muted-foreground">
            Hỗ trợ PDF (.pdf), Word (.docx), Slide PowerPoint (.pptx), Markdown (.md) & Text (.txt) · tối đa 50 MB
          </p>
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

        <div aria-live="polite" data-testid="upload-status">
          {(phase.name === "reading" || phase.name === "processing") && (
            <div className="space-y-2">
              <p className="flex items-center gap-2 text-sm">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {phase.name === "reading" ? "Đang đọc" : "Đang xử lý"} <b className="truncate">{phase.file}</b> —{" "}
                {phase.percent}%
              </p>
              <Progress value={phase.percent} />
            </div>
          )}
          {phase.name === "done" && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="size-4" aria-hidden />
              <span>
                Xong <b>{phase.file}</b>: {phase.units} {phase.label}.
              </span>
              <Button asChild size="sm" variant="outline">
                <Link href={`/app/documents/${phase.docId}`}>Mở tài liệu</Link>
              </Button>
            </div>
          )}
          {phase.name === "error" && (
            <p className="flex items-center gap-2 text-sm text-red-700" role="alert">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              {phase.message}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

