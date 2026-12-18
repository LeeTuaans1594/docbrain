import salienceWeights from "./salience-weights.json";
import { splitSentences } from "@/features/documents/chunker";

export type SalienceRole =
  | "definition"
  | "law_rule"
  | "formula_mechanism"
  | "action_step"
  | "trap_exception"
  | "boilerplate";

export interface SaliencePrediction {
  role: SalienceRole;
  probability: number;
  /** Combined pedagogical importance score in [0.05, 1.0] for prompt compression & 0-token extraction. */
  utilityScore: number;
}

const TERM_INDEX: Map<string, number> = new Map(
  salienceWeights.terms.map((t, idx) => [t, idx]),
);

const ROLE_WEIGHTS = salienceWeights.role_weights as Record<string, number>;

function foldText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

const SALIENCE_DEF_RE =
  /\b(la|duoc dinh nghia|duoc hieu la|khai niem|thuat ngu|bao gom|is defined as|refers to|means|is the ability|is a subfield)\b/;
const SALIENCE_LAW_RE =
  /\b(dieu \d+|khoan \d+|nghi dinh|luat |hien phap|quy che|quy dinh|quy tac|dinh luat|dinh ly|nguyen tac|bat buoc|nghiem cam|under article|pursuant to|according to|theorem|law)\b/;
const SALIENCE_FORM_RE =
  /(=|>=|<=|\^|sqrt|sum\(|det\(|o\(log|o\(n|softmax|nabla|\bnpv\b|\birr\b|\broe\b|\bcagr\b|cong thuc|phuong trinh|bieu thuc|do phuc tap|ty so|ham kich hoat|formula|complexity|equation|updates parameters)/;
const SALIENCE_STEP_RE =
  /(\bbuoc \d+|\bstep \d+|\bbuoc cuoi|\bfirst\b|\bnext\b|\bfinally\b|truoc tien|truoc het|tiep theo|sau khi|tien hanh|thuc hien|de phuc khao)/;
const SALIENCE_TRAP_RE =
  /\b(luu y|ngoai le|canh bao|chu y|tru truong hop|khong ap dung|khong duoc|diem de nham|tuyet doi khong|rieng doi voi|chi bi|exception|caveat|beware|unlike|must not|ignores)\b/;
const SALIENCE_BOILER_RE =
  /\b(chao mung|chao cac ban|loi noi dau|cam on|ban quyen|trang \d+|intentionally left blank|copyright|all rights reserved|moi thac mac|hen gap lai|ket thuc buoi hoc|preface|acknowledgments|header lap|hy vong cuon|tiep noi phan|hinh minh hoa|trong boi canh|inquiries)\b/;

function encodeSalienceInput(rawSentence: string): string {
  const rawLow = rawSentence.toLowerCase();
  const folded = foldText(rawSentence);
  const markers: string[] = [];
  if (SALIENCE_TRAP_RE.test(folded)) markers.push("feat_trap", "feat_trap");
  if (SALIENCE_FORM_RE.test(rawLow) || SALIENCE_FORM_RE.test(folded)) markers.push("feat_formula", "feat_formula");
  if (SALIENCE_STEP_RE.test(folded)) markers.push("feat_step", "feat_step");
  if (SALIENCE_LAW_RE.test(folded)) markers.push("feat_law", "feat_law");
  if (SALIENCE_DEF_RE.test(folded)) markers.push("feat_def");
  if (SALIENCE_BOILER_RE.test(folded)) markers.push("feat_boiler", "feat_boiler");
  return `${folded} ${markers.join(" ")}`.trim();
}

/**
 * M3 (`DocBrain-PedagogicalSalience`): Executes <0.1ms mathematical inference using the trained
 * 6-role TF-IDF + Logistic Regression parameters (`salience-weights.json` from `ml/src/autonomous_study_models.py`).
 */
export function predictSentenceSalience(rawSentence: string): SaliencePrediction {
  const encoded = encodeSalienceInput(rawSentence);
  const tokens = encoded.match(/\b[a-z0-9_]{2,}\b/g) ?? [];
  const tfCounts = new Map<number, number>();

  for (let i = 0; i < tokens.length; i++) {
    const uni = tokens[i]!;
    const uIdx = TERM_INDEX.get(uni);
    if (uIdx !== undefined) tfCounts.set(uIdx, (tfCounts.get(uIdx) ?? 0) + 1);
    if (i + 1 < tokens.length) {
      const bi = `${uni} ${tokens[i + 1]!}`;
      const bIdx = TERM_INDEX.get(bi);
      if (bIdx !== undefined) tfCounts.set(bIdx, (tfCounts.get(bIdx) ?? 0) + 1);
    }
  }

  const sparseIdx: number[] = [];
  const sparseVal: number[] = [];
  let normSq = 0;
  for (const [featIdx, count] of tfCounts.entries()) {
    const idf = salienceWeights.idf[featIdx] ?? 1;
    const val = (1 + Math.log(count)) * idf;
    sparseIdx.push(featIdx);
    sparseVal.push(val);
    normSq += val * val;
  }
  const norm = normSq > 0 ? Math.sqrt(normSq) : 1;

  const logits = salienceWeights.classes.map((_, cIdx) => {
    const row = salienceWeights.coef[cIdx]!;
    let dot = salienceWeights.intercept[cIdx] ?? 0;
    for (let k = 0; k < sparseIdx.length; k++) {
      dot += (row[sparseIdx[k]!] ?? 0) * (sparseVal[k]! / norm);
    }
    return dot;
  });

  const maxLogit = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - maxLogit));
  const sumExp = exps.reduce((a, b) => a + b, 0) || 1;
  const probs = exps.map((e) => e / sumExp);

  let bestIdx = 0;
  let expectedUtility = 0;
  for (let i = 0; i < probs.length; i++) {
    if (probs[i]! > probs[bestIdx]!) bestIdx = i;
    const cls = salienceWeights.classes[i]!;
    expectedUtility += probs[i]! * (ROLE_WEIGHTS[cls] ?? 0.5);
  }

  // Slight information-density bonus for concrete numbers, statutory articles, or equations
  const hasConcreteAnchor = /\d|[=<>]/.test(rawSentence) ? 0.04 : 0;
  const role = (salienceWeights.classes[bestIdx] as SalienceRole) ?? "definition";

  return {
    role,
    probability: Math.round(probs[bestIdx]! * 10000) / 10000,
    utilityScore: Math.min(1, Math.round((expectedUtility + hasConcreteAnchor) * 10000) / 10000),
  };
}

/**
 * Smart Salience-Preserving Unit Compression:
 * - If `text.length <= maxChars`, returns `text` untouched (100% lossless).
 * - When a unit exceeds `maxChars` (long textbook chapters), replaces naive `.slice(0, maxChars)`
 *   (which blindly chops off definitions/laws/formulas at the bottom of a page!) with trained
 *   pedagogical salience selection, keeping the highest-utility sentences in original reading order.
 */
export function compressUnitBySalience(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;

  const rawSentences = text
    .split(/\n+/)
    .flatMap((line) => splitSentences(line))
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawSentences.length <= 2) return text.slice(0, maxChars);

  const scored = rawSentences.map((s, idx) => {
    const pred = predictSentenceSalience(s);
    // Slight anchor boost for the opening sentence of a section so context stays coherent
    const orderAnchor = idx === 0 && pred.role !== "boilerplate" ? 0.08 : 0;
    return { idx, text: s, score: pred.utilityScore + orderAnchor, role: pred.role };
  });

  // Always anchor with sentence 0 first so section introductions/identifiers stay intact
  const pickedIndices: number[] = [0];
  const firstText = rawSentences[0]!.slice(0, maxChars);
  let usedChars = firstText.length;
  const overrides = new Map<number, string>();
  if (rawSentences[0]!.length > maxChars) {
    return firstText;
  }

  const byScore = scored.filter((x) => x.idx !== 0).sort((a, b) => b.score - a.score);

  for (const item of byScore) {
    if (usedChars >= maxChars - 24) break;
    const sepLen = 1;
    const remaining = maxChars - usedChars - sepLen;
    if (item.text.length <= remaining) {
      pickedIndices.push(item.idx);
      usedChars += sepLen + item.text.length;
    } else if (remaining >= 120) {
      pickedIndices.push(item.idx);
      overrides.set(item.idx, item.text.slice(0, remaining));
      usedChars += sepLen + remaining;
      break;
    }
  }

  pickedIndices.sort((a, b) => a - b);
  return pickedIndices.map((i) => overrides.get(i) ?? rawSentences[i]!).join("\n");
}
