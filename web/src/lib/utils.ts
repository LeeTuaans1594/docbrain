export { cn } from "cn";

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "1 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDocKind(doc: { kind: string; title: string }): {
  ext: string;
  unitWord: string;
} {
  const lower = doc.title.toLowerCase();
  if (doc.kind === "pdf") return { ext: "PDF", unitWord: "trang" };
  if (lower.endsWith(".pptx") || lower.includes("slide")) {
    return { ext: "PPTX", unitWord: "slide" };
  }
  if (lower.endsWith(".md")) return { ext: "MD", unitWord: "mục" };
  if (lower.endsWith(".txt")) return { ext: "TXT", unitWord: "mục" };
  return { ext: "DOCX", unitWord: "mục" };
}
