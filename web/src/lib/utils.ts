export { cn } from "cn";

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "1 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDocKind(doc: {
  kind: string;
  title: string;
  progress?: { artifacts?: Record<string, unknown> };
}): {
  ext: string;
  unitWord: string;
} {
  const storedFormat = String(doc.progress?.artifacts?.["source_format"] ?? "").toLowerCase();
  if (storedFormat === "pdf" || doc.kind === "pdf") return { ext: "PDF", unitWord: "trang" };
  if (storedFormat === "pptx") return { ext: "PPTX", unitWord: "slide" };
  if (storedFormat === "md") return { ext: "MD", unitWord: "mục" };
  if (storedFormat === "txt") return { ext: "TXT", unitWord: "mục" };
  if (storedFormat === "docx") return { ext: "DOCX", unitWord: "mục" };

  const lower = doc.title.toLowerCase();
  if (lower.endsWith(".pptx") || /\bslide\b/i.test(lower)) {
    return { ext: "PPTX", unitWord: "slide" };
  }
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return { ext: "MD", unitWord: "mục" };
  if (lower.endsWith(".txt")) return { ext: "TXT", unitWord: "mục" };
  return { ext: "DOCX", unitWord: "mục" };
}
