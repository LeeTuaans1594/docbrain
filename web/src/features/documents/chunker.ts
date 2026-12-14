import { sha256Hex } from "@/lib/hash";
import type { Chunk, ParsedUnit } from "./types";

export const CHUNK_TARGET_CHARS = 1800; // ≈ 450–500 tokens for mixed VI/EN text
export const CHUNK_OVERLAP_CHARS = 200; // ≈ 50–60 tokens

/** Split text into sentences (VI/EN), keeping punctuation and respecting bulleted lines. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+(?=[\p{Lu}\d"“(•\-*])|\n+(?=[•\-*]\s|\d+[.)]\s)/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Keep an MCQ question stem glued to its immediately following option lines inside the same chunk. */
function coalesceExamParagraphs(paras: string[], target: number): string[] {
  const out: string[] = [];
  const isStem = (s: string) => /^(?:câu\s*(?:hỏi)?|question|q)\s*\d+\b/i.test(s.trim());
  const isOption = (s: string) => /^(?:\*|✓|✔|\[x\])?\s*(?:\([A-Fa-f]\)|[A-Fa-f][.)])\s+/.test(s.trim());

  for (const p of paras) {
    const prev = out[out.length - 1];
    if (prev && isOption(p) && (isStem(prev) || isOption(prev) || /\n(?:\([A-Fa-f]\)|[A-Fa-f][.)])\s+/.test(prev))) {
      if (prev.length + p.length + 1 <= target) {
        out[out.length - 1] = `${prev}\n${p}`;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

/** Split one unit's text into pieces ≤ target, breaking at paragraph → sentence boundaries, with overlap. */
export function splitText(text: string, target = CHUNK_TARGET_CHARS, overlap = CHUNK_OVERLAP_CHARS): string[] {
  if (text.length <= target) return text.trim() ? [text.trim()] : [];
  const pieces: string[] = [];
  for (const para of coalesceExamParagraphs(text.split(/\n{2,}/), target)) {
    if (para.length <= target) pieces.push(para);
    else {
      for (const s of splitSentences(para)) {
        if (s.length <= target) pieces.push(s);
        else for (let i = 0; i < s.length; i += target) pieces.push(s.slice(i, i + target)); // pathological
      }
    }
  }
  const chunks: string[] = [];
  let current = "";
  for (const p of pieces) {
    if (current && current.length + p.length + 2 > target) {
      chunks.push(current);
      const tail = current.slice(-overlap);
      const cut = tail.search(/\s/);
      current = (cut >= 0 ? tail.slice(cut + 1) : tail) + "\n\n" + p;
      if (current.length > target) current = p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

/** Section heading carried by a unit label ("Mục 8: Các ảnh hưởng tích cực" → "Các ảnh hưởng tích cực"). */
export function unitHeading(label: string): string {
  return label.replace(/^(?:Trang|Mục|Phần|Slide)\s+\d+(?::\s*)?/i, "").trim();
}

/** Marker line prepended to chunk content so search can match section headings. */
export const HEADING_MARK = "§ ";

/**
 * Chunk a batch of units. Chunks never cross unit (page/section) boundaries, so every
 * citation points to exactly one page (decision D014: citation precision > fewer embeddings).
 * Each chunk is prefixed with its section heading (`§ heading`) so a question that names the
 * section ("ảnh hưởng tích cực") finds it even when the body text never repeats those words.
 * Deterministic & idempotent: chunkIndex = unitIndex * 1000 + sequence.
 */
export async function chunkUnits(
  units: ParsedUnit[],
  ids: { documentId: string; userId: string },
): Promise<Chunk[]> {
  const chunks: Chunk[] = [];
  for (const u of [...units].sort((a, b) => a.index - b.index)) {
    const heading = unitHeading(u.label);
    const parts = splitText(u.text.trim());
    for (let seq = 0; seq < parts.length; seq++) {
      const content = heading ? `${HEADING_MARK}${heading}\n\n${parts[seq]}` : parts[seq];
      chunks.push({
        ...ids,
        chunkIndex: u.index * 1000 + seq,
        unitStart: u.index,
        unitEnd: u.index,
        content,
        contentHash: await sha256Hex(content),
      });
    }
  }
  return chunks;
}
