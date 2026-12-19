/** Domain types for documents (shared by client & server). */

export type DocumentKind = "pdf" | "docx";

export type FileFormat = "pdf" | "docx" | "pptx" | "md" | "txt";

export type DocumentStatus = "uploaded" | "parsing" | "embedding" | "ready" | "failed";

/** A citable unit: a PDF page or a DOCX section. `index` is 1-based. */
export interface ParsedUnit {
  index: number;
  label: string;
  text: string;
}

export type ParseWarning = "no_text" | "some_pages_empty";

export type AnswerProvenance = "source_marked" | "ai_verified" | "needs_review" | "user_verified";

export interface ExtractedMcqItem {
  /** 1-based global sequential ID across the whole document. */
  id: number;
  /** Number printed in the exam (may reset per section/Bài). */
  questionNumber: number;
  /** Human-readable label, e.g. "Bài 4 · Câu 1" or "Câu 1". */
  displayLabel: string;
  /** Section heading if present. */
  section?: string;
  /** 1-based ParsedUnit index for clickable [Mục N] / [Trang N] reader citations. */
  unitIndex: number;
  question: string;
  /** Clean option bodies (without leading "A. " prefix). */
  options: string[];
  /** Present when the source file itself marked the answer(s) via color/highlight/bold/underline/key. */
  sourceCorrectIndices?: number[];
  sourceSignal?: "highlight" | "color" | "underline" | "bold" | "inline_marker" | "answer_key";
}

export interface ExtractedEssayItem {
  id: number;
  questionNumber: number;
  displayLabel: string;
  section?: string;
  unitIndex: number;
  prompt: string;
  points?: string;
}

export interface ExtractedExamBank {
  mcqs: ExtractedMcqItem[];
  essays: ExtractedEssayItem[];
  answeredCount: number;
  unansweredCount: number;
}

export interface ParsedDocument {
  kind: DocumentKind;
  title: string;
  units: ParsedUnit[];
  warnings: ParseWarning[];
  examBank?: ExtractedExamBank;
}

export interface DocumentProgress {
  unitsReceived: number;
  chunksTotal: number;
  chunksEmbedded: number;
  /** Cached generated artifacts keyed by `<type>:<params>` (F04 summary, F06 quiz). */
  artifacts?: Record<string, unknown>;
}

export interface DocumentRecord {
  id: string;
  userId: string;
  title: string;
  kind: DocumentKind;
  sizeBytes: number;
  unitCount: number;
  status: DocumentStatus;
  progress: DocumentProgress;
  error?: string;
  createdAt: string;
}

export interface Chunk {
  documentId: string;
  userId: string;
  /** Deterministic: unitStart * 1000 + sequence within the unit (idempotent upserts). */
  chunkIndex: number;
  unitStart: number;
  unitEnd: number;
  content: string;
  contentHash: string;
  embedding?: number[];
}

export const LIMITS = {
  maxFileBytes: 50 * 1024 * 1024,
  maxUnits: 600,
  /** Units per ingestion batch (keeps request bodies far below Vercel's 4.5 MB). */
  unitsPerBatch: 20,
  maxBatchChars: 1_000_000,
  /** Fewer meaningful chars than this per page on average → probably a scanned PDF. */
  minCharsPerPage: 20,
} as const;

export const ACCEPTED_MIME: Record<string, FileFormat> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/markdown": "md",
  "text/plain": "txt",
};

export function detectFormat(file: { name: string; type: string }): FileFormat | null {
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "pptx") return "pptx";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "txt") return "txt";
  if (ACCEPTED_MIME[file.type]) return ACCEPTED_MIME[file.type];
  return null;
}

export function detectKind(file: { name: string; type: string }): DocumentKind | null {
  const fmt = detectFormat(file);
  if (!fmt) return null;
  return fmt === "pdf" ? "pdf" : "docx";
}

/** Client-side pre-checks before parsing. Returns the kind, original format, or an error code. */
export function validateFile(file: { name: string; type: string; size: number }):
  | { ok: true; kind: DocumentKind; format: FileFormat }
  | { ok: false; error: "unsupported" | "too_large" | "empty" } {
  const format = detectFormat(file);
  if (!format) return { ok: false, error: "unsupported" };
  const kind: DocumentKind = format === "pdf" ? "pdf" : "docx";
  if (file.size === 0) return { ok: false, error: "empty" };
  if (file.size > LIMITS.maxFileBytes) return { ok: false, error: "too_large" };
  return { ok: true, kind, format };
}

