import { LIMITS, type ParsedUnit } from "./types";

/** Group units into request batches respecting unit-count and char limits. */
export function makeBatches(
  units: ParsedUnit[],
  maxUnits: number = LIMITS.unitsPerBatch,
  maxChars: number = LIMITS.maxBatchChars,
): ParsedUnit[][] {
  const batches: ParsedUnit[][] = [];
  let current: ParsedUnit[] = [];
  let chars = 0;
  for (const u of units) {
    const text = u.text.length > maxChars ? u.text.slice(0, maxChars) : u.text;
    if (current.length && (current.length >= maxUnits || chars + text.length > maxChars)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(text === u.text ? u : { ...u, text });
    chars += text.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

