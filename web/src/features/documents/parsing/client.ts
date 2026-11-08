"use client";

import type { DocumentKind, ParsedDocument } from "../types";
import type { WorkerResponse } from "./parser.worker";

const SOURCE = "docbrain";

/** True when the browser supports what unpdf/PDF.js needs (ES2025 Iterator helpers). */
export function isBrowserSupported(): boolean {
  return typeof globalThis !== "undefined" && "Iterator" in globalThis && typeof Worker !== "undefined";
}

/** Parse a file in a Web Worker, reporting progress. */
export function parseInWorker(
  file: File,
  kind: DocumentKind,
  onProgress: (done: number, total: number) => void,
): Promise<ParsedDocument> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./parser.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (msg?.source !== SOURCE) return; // PDF.js internal messages
      if (msg.type === "progress") onProgress(msg.done, msg.total);
      else {
        worker.terminate();
        if (msg.type === "done") resolve(msg.doc);
        else reject(new Error(msg.message));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || "worker_failed"));
    };
    worker.postMessage({ source: SOURCE, file, kind });
  });
}
