"use client";

export const MAX_VISION_PAGES = 5;
export const MAX_VISION_TOTAL_BYTES = 3.2 * 1024 * 1024;
const MAX_IMAGE_WIDTH = 1400;
const JPEG_QUALITY = 0.72;

export interface VisionPagePayload {
  blobs: Blob[];
  labels: string[];
  totalPages: number;
  startPage: number;
  endPage: number;
  truncated: boolean;
}

/** Computes clamped inclusive 1-based OCR page range `[startPage, endPage]` capped at `maxPages`. */
export function computeOcrPageRange(
  totalPages: number,
  maxPages = MAX_VISION_PAGES,
  requestedStart = 1,
): { startPage: number; endPage: number; truncated: boolean } {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeMax = Math.max(1, Math.floor(maxPages));
  const startPage = Math.min(safeTotal, Math.max(1, Math.floor(requestedStart || 1)));
  const endPage = Math.min(safeTotal, startPage + safeMax - 1);
  return { startPage, endPage, truncated: startPage > 1 || endPage < safeTotal };
}

/** Compresses a phone photo / image file into a lean JPEG Blob (<=1400px wide) to fit Vercel's 4.5MB limit. */
export async function compressImageToJpegBlob(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = bitmap.width > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas_unavailable");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) throw new Error("image_compress_failed");
    return blob;
  } finally {
    bitmap.close();
  }
}

/**
 * Renders the first `<= 5` pages of a scanned PDF on the client canvas to compact JPEG blobs
 * using the already-bundled `unpdf`/PDF.js engine — zero WASM OCR, zero raw base64 bloat.
 */
export async function renderScannedPdfPagesToJpegs(
  file: File,
  maxPages = MAX_VISION_PAGES,
  requestedStart = 1,
): Promise<VisionPagePayload> {
  const { getDocumentProxy } = await import("unpdf");
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await getDocumentProxy(data);
  const totalPages = pdf.numPages;
  const { startPage, endPage, truncated } = computeOcrPageRange(totalPages, maxPages, requestedStart);
  const blobs: Blob[] = [];
  const labels: string[] = [];

  for (let i = startPage; i <= endPage; i++) {
    const page = await pdf.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(1.8, Math.max(1.0, MAX_IMAGE_WIDTH / Math.max(1, baseVp.width)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas_unavailable");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // PDF.js v5 accepts `{ canvas, canvasContext, viewport }`
    await page.render({ canvas, canvasContext: ctx, viewport: vp } as Parameters<typeof page.render>[0]).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", JPEG_QUALITY),
    );
    if (!blob) throw new Error("pdf_render_failed");
    blobs.push(blob);
    labels.push(`Trang ${i}`);
  }

  return {
    blobs,
    labels,
    totalPages,
    startPage,
    endPage,
    truncated,
  };
}

/** Uploads compressed image blobs via binary multipart/form-data to `/api/ocr-fallback`. */
export async function requestVisionOcr(
  blobs: Blob[],
  labels: string[],
): Promise<
  | { ok: true; units: { index: number; label: string; text: string }[]; lowConfidence: boolean }
  | { ok: false; error: string; retryAfterSec?: number }
> {
  const totalBytes = blobs.reduce((s, b) => s + b.size, 0);
  if (totalBytes > MAX_VISION_TOTAL_BYTES) {
    return { ok: false, error: "payload_too_large" };
  }
  const fd = new FormData();
  blobs.forEach((blob, idx) => {
    fd.append(`file_${idx}`, new File([blob], `page-${idx + 1}.jpg`, { type: "image/jpeg" }));
    fd.append(`label_${idx}`, labels[idx] ?? `Trang ${idx + 1}`);
  });
  const res = await fetch("/api/ocr-fallback", { method: "POST", body: fd });
  const json = (await res.json().catch(() => ({}))) as {
    units?: { index: number; label: string; text: string }[];
    lowConfidence?: boolean;
    error?: string;
    retryAfterSec?: number;
  };
  if (!res.ok || !json.units) {
    return {
      ok: false,
      error: json.error ?? `http_${res.status}`,
      retryAfterSec: json.retryAfterSec,
    };
  }
  return { ok: true, units: json.units, lowConfidence: Boolean(json.lowConfidence) };
}

