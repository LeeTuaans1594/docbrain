/// <reference lib="webworker" />
/**
 * Web Worker: parses PDF/DOCX off the main thread so the UI stays responsive.
 * Messages are namespaced with `source: "docbrain"` because PDF.js, when loaded
 * inside a worker, posts its own internal messages on the same channel.
 */
import { parseDocx, parseMarkdownOrText, parsePdf, parsePptx } from "./parsers";
import { detectFormat, type DocumentKind, type ParsedDocument } from "../types";

export const SOURCE = "docbrain" as const;

export type WorkerRequest = { source: typeof SOURCE; file: File; kind: DocumentKind };
export type WorkerResponse = { source: typeof SOURCE } & (
  | { type: "progress"; done: number; total: number }
  | { type: "done"; doc: ParsedDocument }
  | { type: "error"; message: string }
);

type Payload = WorkerResponse extends infer R ? (R extends WorkerResponse ? Omit<R, "source"> : never) : never;
const post = (msg: Payload) => (self as unknown as Worker).postMessage({ source: SOURCE, ...msg });

self.addEventListener("message", async (e: MessageEvent<WorkerRequest>) => {
  if (e.data?.source !== SOURCE) return; // ignore PDF.js internal traffic
  const { file, kind } = e.data;
  try {
    const buf = await file.arrayBuffer();
    const onProgress = (done: number, total: number) => post({ type: "progress", done, total });
    const fmt = detectFormat({ name: file.name, type: file.type });
    const doc =
      kind === "pdf" || fmt === "pdf"
        ? await parsePdf(new Uint8Array(buf), file.name, onProgress)
        : fmt === "pptx"
          ? await parsePptx(buf, file.name, onProgress)
          : fmt === "md" || fmt === "txt"
            ? await parseMarkdownOrText(buf, file.name, onProgress)
            : await parseDocx(buf, file.name, onProgress);
    post({ type: "done", doc });
  } catch (err) {
    console.error("[parser.worker]", err);
    const message = err instanceof Error ? err.message || err.name : String(err);
    post({ type: "error", message: message || "parse_failed" });
  }
});
