import weightsBundle from "./docbrain-net-weights.json";
import { splitSentences } from "@/features/documents/chunker";
import type { ParsedUnit } from "@/features/documents/types";

export type DocArchetypeSlug =
  | "exam_questions"
  | "textbook_monograph"
  | "lecture_slides"
  | "stem_technical"
  | "policy_handbook"
  | "study_notes";

export type SalienceRoleSlug =
  | "definition"
  | "law_rule"
  | "formula_mechanism"
  | "action_step"
  | "trap_exception"
  | "boilerplate";

interface QuantizedMatrixPkg {
  shape: number[];
  scales: number[];
  q_b64: string;
}

interface DecodedMatrix {
  rows: number;
  cols: number;
  data: Float32Array;
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function dequantizeInt8Matrix(pkg: QuantizedMatrixPkg): DecodedMatrix {
  const rows = pkg.shape[0]!;
  const cols = pkg.shape[1]!;
  const raw = decodeBase64ToBytes(pkg.q_b64);
  const out = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const scale = pkg.scales[r] ?? 1;
    const rowOff = r * cols;
    for (let c = 0; c < cols; c++) {
      const byte = raw[rowOff + c] ?? 0;
      const signed = byte > 127 ? byte - 256 : byte;
      out[rowOff + c] = signed * scale;
    }
  }
  return { rows, cols, data: out };
}

function denseMatVec(mat: DecodedMatrix, x: Float32Array, bias: readonly number[], applyRelu: boolean): Float32Array {
  const { rows, cols, data } = mat;
  const out = new Float32Array(rows);
  for (let r = 0; r < rows; r++) {
    let acc = bias[r] ?? 0;
    const off = r * cols;
    for (let c = 0; c < cols; c++) {
      acc += data[off + c]! * x[c]!;
    }
    out[r] = applyRelu && acc < 0 ? 0 : acc;
  }
  return out;
}

function softmaxScaled(logits: Float32Array, temperature = 1): number[] {
  const invT = 1 / Math.max(temperature, 1e-4);
  let maxVal = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    const v = logits[i]! * invT;
    if (v > maxVal) maxVal = v;
  }
  const exps = new Array<number>(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp(logits[i]! * invT - maxVal);
    exps[i] = e;
    sum += e;
  }
  const denom = sum || 1;
  return exps.map((e) => e / denom);
}

export function foldTextAscii(s: string): string {
  return (s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

const TOKEN_RE = /\b(?:[a-z0-9]{2,}|\d)\b/g;

function computeSparseTfidf(
  rawText: string,
  termIndex: Map<string, number>,
  idf: readonly number[],
): [number, number][] {
  const folded = foldTextAscii(rawText);
  const toks = folded.match(TOKEN_RE) ?? [];
  const counts = new Map<number, number>();
  for (let i = 0; i < toks.length; i++) {
    const uni = toks[i]!;
    const uId = termIndex.get(uni);
    if (uId !== undefined) counts.set(uId, (counts.get(uId) ?? 0) + 1);
    if (i + 1 < toks.length) {
      const bi = `${uni} ${toks[i + 1]!}`;
      const bId = termIndex.get(bi);
      if (bId !== undefined) counts.set(bId, (counts.get(bId) ?? 0) + 1);
    }
  }
  if (counts.size === 0) return [];
  const entries: [number, number][] = [];
  let normSq = 0;
  for (const [featId, tf] of counts.entries()) {
    const val = (1 + Math.log(tf)) * (idf[featId] ?? 1);
    entries.push([featId, val]);
    normSq += val * val;
  }
  const invNorm = 1 / (Math.sqrt(normSq) || 1);
  for (let i = 0; i < entries.length; i++) {
    entries[i]![1] *= invNorm;
  }
  return entries;
}

// --- Decode Int8 Weight Matrices Once at Module Load (< 1.5ms, ~333 KB disk footprint) ---

function sparseFirstLayerRelu(
  mat: DecodedMatrix,
  sparseEntries: readonly [number, number][],
  denseTailOffset: number,
  denseTail: readonly number[],
  bias: readonly number[],
): Float32Array {
  const { rows, cols, data } = mat;
  const out = new Float32Array(rows);
  const nnz = sparseEntries.length;
  const tailLen = denseTail.length;
  for (let r = 0; r < rows; r++) {
    let acc = bias[r] ?? 0;
    const off = r * cols;
    for (let k = 0; k < nnz; k++) {
      const pair = sparseEntries[k]!;
      acc += data[off + pair[0]]! * pair[1];
    }
    for (let t = 0; t < tailLen; t++) {
      const v = denseTail[t]!;
      if (v !== 0) acc += data[off + denseTailOffset + t]! * v;
    }
    out[r] = acc < 0 ? 0 : acc;
  }
  return out;
}

const MACRO_CFG = weightsBundle.macro_multitask;
const MACRO_TERM_INDEX = new Map<string, number>(MACRO_CFG.vocab.map((t, i) => [t, i]));
const MACRO_W1 = dequantizeInt8Matrix(MACRO_CFG.W1);
const MACRO_W_DOM = dequantizeInt8Matrix(MACRO_CFG.W_domain);
const MACRO_W_ARCH = dequantizeInt8Matrix(MACRO_CFG.W_archetype);

const MICRO_CFG = weightsBundle.micro_salience;
const MICRO_TERM_INDEX = new Map<string, number>(MICRO_CFG.vocab.map((t, i) => [t, i]));
const MICRO_W1 = dequantizeInt8Matrix(MICRO_CFG.W1);
const MICRO_W2 = dequantizeInt8Matrix(MICRO_CFG.W2);
const MICRO_ROLE_WEIGHTS = MICRO_CFG.role_weights as Record<string, number>;

const BILINGUAL_CFG = weightsBundle.bilingual_768;
const BILINGUAL_TERM_INDEX = new Map<string, number>(BILINGUAL_CFG.vocab.map((t, i) => [t, i]));
const BILINGUAL_W_CONCEPT = dequantizeInt8Matrix(BILINGUAL_CFG.W_concept);

const RERANK_CFG = weightsBundle.reranker;

// --- 1. Level 1 Macro Multi-Task Forward Pass (10 Domains + 6 Archetypes + Calibrated Entropy OOD) ---

export function extractStructuralDensities(
  unitCount: number,
  avgChars: number,
  slideLabelRatio: number,
  sampleText: string,
): number[] {
  const lines = (sampleText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const nLines = Math.max(1, lines.length);
  let qLines = 0;
  let optLines = 0;
  for (const ln of lines) {
    if (/^(?:câu|cau|question|q|bài|bai)\s*\d+\s*[:.)]/i.test(ln) || ln.endsWith("?")) qLines++;
    const inlineOpts = ln.match(/(?:^|\s)[A-D][.)]\s+\S/g) ?? [];
    if (/^[A-D][.):]\s+\S/.test(ln) || inlineOpts.length >= 2) optLines++;
  }
  const codeHits = (
    sampleText.match(
      /\b(?:function|const|let|interface|return|import|export|async|await|def|class|SELECT|FROM|WHERE)\b|[{}();=>]{2,}/g,
    ) ?? []
  ).length;
  const mathHits = (
    sampleText.match(
      /(?:=|\^|>=|<=|∑|∫|√|\b(?:lim|sin|cos|log|ln|det|matrix|NPV|IRR|ROE|CAGR|argmax|softmax)\b)/g,
    ) ?? []
  ).length;
  const stepHits = (
    sampleText.match(
      /\b(?:bước\s*\d+|buoc\s*\d+|step\s*\d+|điều\s*\d+|dieu\s*\d+|khoản\s*\d+|hồ sơ|thủ tục|quy trình|biểu mẫu|cổng thông tin)\b/gi,
    ) ?? []
  ).length;
  const words = Math.max(20, sampleText.trim().split(/\s+/).filter(Boolean).length);

  return [
    Math.min(1, unitCount / 30),
    Math.min(1, avgChars / 2200),
    Math.min(1, Math.max(0, slideLabelRatio)),
    Math.min(1, (qLines / nLines) * 3.0),
    Math.min(1, (optLines / nLines) * 2.5),
    Math.min(1, (codeHits / words) * 14.0),
    Math.min(1, (mathHits / words) * 12.0),
    Math.min(1, (stepHits / words) * 14.0),
  ];
}

export interface MacroMultiTaskPrediction {
  domain: string;
  domainProbability: number;
  domainEntropy: number;
  domainProbabilities: Record<string, number>;
  isOodNoise: boolean;
  archetype: DocArchetypeSlug;
  archetypeProbability: number;
  archetypeProbabilities: Record<string, number>;
}

export function predictDocBrainMacro(
  rawText: string,
  structural?: { unitCount: number; avgChars: number; slideRatio: number },
): MacroMultiTaskPrediction {
  const vocabLen = MACRO_CFG.idf.length;
  const sparseLex = computeSparseTfidf(rawText, MACRO_TERM_INDEX, MACRO_CFG.idf);
  const hasLexical = sparseLex.length > 0;

  const uCnt = structural?.unitCount ?? 6;
  const avgC = structural?.avgChars ?? Math.max(250, rawText.length);
  const slR = structural?.slideRatio ?? 0;
  const sScale = MACRO_CFG.structural_scale;
  const structScaled = extractStructuralDensities(uCnt, avgC, slR, rawText).map((v) => v * sScale);

  const h = sparseFirstLayerRelu(MACRO_W1, sparseLex, vocabLen, structScaled, MACRO_CFG.b1);
  const zDom = denseMatVec(MACRO_W_DOM, h, MACRO_CFG.b_domain, false);
  const zArch = denseMatVec(MACRO_W_ARCH, h, MACRO_CFG.b_archetype, false);

  const pDom = softmaxScaled(zDom, MACRO_CFG.temperature_domain);
  const pArch = softmaxScaled(zArch, MACRO_CFG.temperature_archetype);

  let bestDomIdx = 0;
  for (let i = 1; i < pDom.length; i++) if (pDom[i]! > pDom[bestDomIdx]!) bestDomIdx = i;
  let bestArchIdx = 0;
  for (let i = 1; i < pArch.length; i++) if (pArch[i]! > pArch[bestArchIdx]!) bestArchIdx = i;

  let ent = 0;
  for (const p of pDom) if (p > 1e-12) ent -= p * Math.log(p);
  const normEntropy = Math.round((ent / Math.log(Math.max(2, pDom.length))) * 10000) / 10000;

  const topDom = MACRO_CFG.domain_labels[bestDomIdx] ?? "khac";
  const topDomProb = Math.round(pDom[bestDomIdx]! * 10000) / 10000;
  const isOod =
    !hasLexical ||
    topDom === "khac" ||
    topDomProb < MACRO_CFG.ood_min_prob ||
    normEntropy > MACRO_CFG.ood_max_entropy;

  const domainProbabilities = Object.fromEntries(
    MACRO_CFG.domain_labels.map((cls, i) => [cls, Math.round(pDom[i]! * 10000) / 10000]),
  );
  const archetypeProbabilities = Object.fromEntries(
    MACRO_CFG.archetype_labels.map((cls, i) => [cls, Math.round(pArch[i]! * 10000) / 10000]),
  );

  return {
    domain: isOod ? "khac" : topDom,
    domainProbability: topDomProb,
    domainEntropy: normEntropy,
    domainProbabilities,
    isOodNoise: isOod,
    archetype: (MACRO_CFG.archetype_labels[bestArchIdx] as DocArchetypeSlug) ?? "textbook_monograph",
    archetypeProbability: Math.round(pArch[bestArchIdx]! * 10000) / 10000,
    archetypeProbabilities,
  };
}

// --- 2. Level 2 Micro Pedagogical Sentence Salience Trunk (`806 -> 48 ReLU -> 6 Roles`) ---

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

export interface MicroSaliencePrediction {
  role: SalienceRoleSlug;
  probability: number;
  utilityScore: number;
}

export function predictDocBrainSalience(rawSentence: string): MicroSaliencePrediction {
  const vocabLen = MICRO_CFG.idf.length;
  const sparseLex = computeSparseTfidf(rawSentence, MICRO_TERM_INDEX, MICRO_CFG.idf);

  const rawLow = rawSentence.toLowerCase();
  const folded = foldTextAscii(rawSentence);
  const dScale = MICRO_CFG.discourse_scale;
  const discourseTail = [
    SALIENCE_DEF_RE.test(folded) ? dScale : 0,
    SALIENCE_LAW_RE.test(folded) ? dScale : 0,
    SALIENCE_FORM_RE.test(rawLow) || SALIENCE_FORM_RE.test(folded) ? dScale : 0,
    SALIENCE_STEP_RE.test(folded) ? dScale : 0,
    SALIENCE_TRAP_RE.test(folded) ? dScale : 0,
    SALIENCE_BOILER_RE.test(folded) ? dScale : 0,
  ];

  const h = sparseFirstLayerRelu(MICRO_W1, sparseLex, vocabLen, discourseTail, MICRO_CFG.b1);
  const z = denseMatVec(MICRO_W2, h, MICRO_CFG.b2, false);
  const probs = softmaxScaled(z, MICRO_CFG.temperature);

  let bestIdx = 0;
  let expectedUtility = 0;
  for (let i = 0; i < probs.length; i++) {
    if (probs[i]! > probs[bestIdx]!) bestIdx = i;
    const cls = MICRO_CFG.role_labels[i]!;
    expectedUtility += probs[i]! * (MICRO_ROLE_WEIGHTS[cls] ?? 0.5);
  }
  const concreteBonus = /\d|[=<>]/.test(rawSentence) ? 0.03 : 0;
  return {
    role: (MICRO_CFG.role_labels[bestIdx] as SalienceRoleSlug) ?? "definition",
    probability: Math.round(probs[bestIdx]! * 10000) / 10000,
    utilityScore: Math.round(Math.min(1, Math.max(0.02, expectedUtility + concreteBonus)) * 10000) / 10000,
  };
}

export function compressTextWithDocBrainSalience(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  if (maxChars <= 80) return clean.slice(0, maxChars);

  const rawLines = clean
    .split(/\n+/)
    .flatMap((line) => splitSentences(line))
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawLines.length <= 1) return clean.slice(0, maxChars);

  const scored = rawLines.map((sent, idx) => {
    const pred = predictDocBrainSalience(sent);
    const anchorBoost = idx === 0 && sent.length <= 140 ? 2.0 : 0;
    return { idx, sent, score: pred.utilityScore + anchorBoost };
  });
  const bySalience = [...scored].sort((a, b) => b.score - a.score);
  const selected: typeof scored = [];
  let usedChars = 0;
  for (const cand of bySalience) {
    const sep = selected.length > 0 ? 1 : 0;
    if (usedChars + cand.sent.length + sep <= maxChars) {
      selected.push(cand);
      usedChars += cand.sent.length + sep;
    } else if (selected.length === 0) {
      return cand.sent.slice(0, maxChars);
    }
  }
  selected.sort((a, b) => a.idx - b.idx);
  return selected.map((s) => s.sent).join(" ");
}

// --- 3. Answer-Type + Salience Reranker & Bilingual 768d Concept Projector ---

const STOPWORDS = new Set(
  (
    "la cua gi va cac nhung co khong duoc trong cho voi mot nay do thi ma de nao sao nhu the bang " +
    "bao nhieu hay ve den khi theo tai lieu xin hoi giai thich " +
    "the is are a an of what to in and or how why which who for on by with be does do " +
    "explain clearly summarize please can could would should about from according"
  ).split(" "),
);

function tokenizeContentWords(s: string): string[] {
  const raw = foldTextAscii(s).match(/[a-z0-9]+/g) ?? [];
  return raw.filter((t) => /\d/.test(t) || (t.length > 1 && !STOPWORDS.has(t)));
}

const AGE_Q_RE = /\b(bao nhieu tuoi|may tuoi|do tuoi|tuoi|bao nhieu|how many|what age|minimum age)\b/;
const AGE_P_RE = /\b(\d+\s*(tuoi|nam|ngay|thang|phan tram|%)|tu\s+du\s+\d+|\d+\s*years?\s*old|eighteen|sixteen)\b/;
const LAW_Q_RE = /\b(dieu|khoan|nghi dinh|luat|hien phap|article|clause|statute|3nf|2nf)\b/;
const LAW_P_RE = /\b(dieu\s+\d+|khoan\s+\d+|nghi dinh\s+\d+|luat\s+[a-z]|article\s+\d+|3nf|2nf)\b/;
const TIME_Q_RE = /\b(nam nao|khi nao|bao lau|thoi han|thoi gian|moc thoi gian|when|what year|how long|deadline)\b/;
const TIME_P_RE =
  /\b(nam\s+\d{4}|(1010|19\d\d|20\d\d)|\d+\s*(ngay|thang|gio|phut|giay|seconds?|minutes?|days?|months?|hours?|years?))\b/;
const FORM_Q_RE = /\b(cong thuc|do phuc tap|cach tinh|phuong trinh|bieu thuc|ham|cu phap|formula|complexity|equation|calculate)\b/;
const FORM_P_RE = /(=|o\(log|o\(n|sqrt|sum|det\(|npv|irr|roe|softmax|lambda|delta|\^)/;
const DEF_Q_RE = /\b(la gi|duoc hieu la gi|duoc dinh nghia|khai niem|dinh nghia|ban chat|what is|how is|define|definition of|meaning of)\b/;
const DEF_P_RE =
  /\b(la\s+mot|la\s+qua\s+trinh|la\s+su|la\s+mon|la\s+gia\s+tri|duoc\s+dinh\s+nghia|khai\s+niem|is\s+defined\s+as|refers\s+to|means)\b/;

export function extractDocBrainRerankerFeatures(question: string, heading: string, passage: string): number[] {
  const qf = foldTextAscii(question);
  const hf = foldTextAscii(heading);
  const pf = foldTextAscii(passage);
  const qToks = tokenizeContentWords(question);
  if (qToks.length === 0) return new Array<number>(11).fill(0);

  const hToks = new Set(tokenizeContentWords(heading));
  const pToksList = tokenizeContentWords(passage);
  const pToks = new Set(pToksList);
  const qUnique = [...new Set(qToks)];

  let lexHits = 0;
  for (const t of qUnique) if (pToks.has(t)) lexHits++;
  const lexicalHitRatio = lexHits / qUnique.length;

  let bigramHitRatio = lexicalHitRatio;
  if (qToks.length >= 2) {
    const pJoined = pToksList.join(" ");
    let biHits = 0;
    for (let i = 0; i < qToks.length - 1; i++) {
      if (pJoined.includes(`${qToks[i]} ${qToks[i + 1]}`)) biHits++;
    }
    bigramHitRatio = biHits / (qToks.length - 1);
  }

  let headHits = 0;
  for (const t of qUnique) if (hToks.has(t)) headHits++;
  const headingHitRatio = headHits / qUnique.length;

  const qNums = new Set(qf.match(/\b\d+\b/g) ?? []);
  let numberCodeMatch = 0;
  if (qNums.size > 0) {
    const pNums = new Set(`${hf} ${pf}`.match(/\b\d+\b/g) ?? []);
    let m = 0;
    for (const num of qNums) if (pNums.has(num)) m++;
    numberCodeMatch = m / qNums.size;
  }

  const combinedP = `${hf} ${pf}`;
  const ageAff = AGE_Q_RE.test(qf) && AGE_P_RE.test(combinedP) ? 1 : 0;
  const lawAff = LAW_Q_RE.test(qf) && LAW_P_RE.test(combinedP) ? 1 : 0;
  const timeAff = TIME_Q_RE.test(qf) && TIME_P_RE.test(combinedP) ? 1 : 0;
  const formAff = FORM_Q_RE.test(qf) && FORM_P_RE.test(passage.toLowerCase()) ? 1 : 0;
  const defAff = DEF_Q_RE.test(qf) && DEF_P_RE.test(combinedP) ? 1 : 0;
  const infoDensity = pToksList.length >= 6 ? Math.min(1, pToksList.length / 35) : 0.15;
  const salienceUtility = predictDocBrainSalience(passage).utilityScore;

  return [
    lexicalHitRatio,
    bigramHitRatio,
    headingHitRatio,
    numberCodeMatch,
    ageAff,
    lawAff,
    timeAff,
    formAff,
    defAff,
    infoDensity,
    salienceUtility,
  ];
}

export function predictDocBrainPairRelevance(question: string, heading: string, passage: string): number {
  const feats = extractDocBrainRerankerFeatures(question, heading, passage);
  let logit = RERANK_CFG.intercept;
  for (let i = 0; i < feats.length; i++) {
    logit += (RERANK_CFG.coef[i] ?? 0) * feats[i]!;
  }
  return 1 / (1 + Math.exp(-logit));
}

function fnv1a32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function embedDocBrainBilingual768(text: string, dim = BILINGUAL_CFG.embedding_dim): number[] {
  const folded = foldTextAscii(text);
  if (dim !== BILINGUAL_CFG.embedding_dim) {
    const v = new Float64Array(dim);
    for (const t of folded.match(/[a-z0-9]+/g) ?? []) {
      const h = fnv1a32(t);
      v[h % dim] += h & 1 ? 1 : -1;
    }
    let nSq = 0;
    for (let i = 0; i < dim; i++) nSq += v[i]! * v[i]!;
    const n = Math.sqrt(nSq) || 1;
    return Array.from(v, (val) => val / n);
  }

  const cDim = BILINGUAL_CFG.concept_dim;
  const hDim = BILINGUAL_CFG.hash_dim;
  const sparseConcept = computeSparseTfidf(text, BILINGUAL_TERM_INDEX, BILINGUAL_CFG.idf);

  const cVec = new Float32Array(cDim);
  if (sparseConcept.length > 0) {
    const cLogits = new Float32Array(cDim);
    const { cols, data } = BILINGUAL_W_CONCEPT;
    for (let r = 0; r < cDim; r++) {
      let acc = BILINGUAL_CFG.b_concept[r] ?? 0;
      const off = r * cols;
      for (let k = 0; k < sparseConcept.length; k++) {
        const pair = sparseConcept[k]!;
        acc += data[off + pair[0]]! * pair[1];
      }
      cLogits[r] = acc;
    }
    const cProbs = softmaxScaled(cLogits, 1.0);
    const mean = 1 / cDim;
    let cNormSq = 0;
    for (let i = 0; i < cDim; i++) {
      const v = cProbs[i]! - mean;
      cVec[i] = v;
      cNormSq += v * v;
    }
    const cNorm = Math.sqrt(cNormSq) || 1;
    for (let i = 0; i < cDim; i++) cVec[i] = (cVec[i]! / cNorm) * 0.86;
  }

  const sub = new Float32Array(hDim);
  const toks = folded.match(TOKEN_RE) ?? [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    const h = fnv1a32(t);
    sub[h % hDim] += h & 1 ? 1.0 : -1.0;
    if (i + 1 < toks.length) {
      const hb = fnv1a32(`${t}_${toks[i + 1]!}`);
      sub[hb % hDim] += hb & 1 ? 0.7 : -0.7;
    }
    if (t.length >= 5) {
      for (let k = 0; k < t.length - 3; k++) {
        const hs = fnv1a32(t.slice(k, k + 4));
        sub[hs % hDim] += hs & 1 ? 0.3 : -0.3;
      }
    }
  }
  let sNormSq = 0;
  for (let i = 0; i < hDim; i++) sNormSq += sub[i]! * sub[i]!;
  const sNorm = Math.sqrt(sNormSq) || 1;

  const full = new Array<number>(dim);
  let fNormSq = 0;
  for (let i = 0; i < cDim; i++) {
    full[i] = cVec[i]!;
    fNormSq += cVec[i]! * cVec[i]!;
  }
  for (let i = 0; i < hDim; i++) {
    const v = (sub[i]! / sNorm) * 0.51;
    full[cDim + i] = v;
    fNormSq += v * v;
  }
  const fNorm = Math.sqrt(fNormSq) || 1;
  for (let i = 0; i < dim; i++) full[i]! /= fNorm;
  return full;
}

// --- 4. Live Document X-Ray Diagnostics (`DocBrain-Net` Live Thesis & Student Inspector) ---

const DOMAIN_META_VI: Record<string, { label: string; icon: string }> = {
  cntt: { label: "CNTT & Khoa học Dữ liệu", icon: "💻" },
  toan: { label: "Toán học & Thống kê", icon: "📐" },
  "kinh-te": { label: "Kinh tế & Tài chính", icon: "📈" },
  "khoa-hoc": { label: "Khoa học Tự nhiên", icon: "🔬" },
  "xa-hoi": { label: "Pháp luật & Khoa học Xã hội", icon: "⚖️" },
  "quoc-phong": { label: "GDQP & An ninh", icon: "🛡️" },
  "hanh-chinh": { label: "Hướng dẫn & Thủ tục Học vụ", icon: "📋" },
  "ngoai-ngu": { label: "Ngoại ngữ & IELTS/TOEIC", icon: "🌐" },
  "y-duoc": { label: "Y sinh & Dược học", icon: "🩺" },
  khac: { label: "Khác / Ngoài chuyên ngành", icon: "🗂️" },
};

const ARCHETYPE_LABEL_VI: Record<DocArchetypeSlug, string> = {
  exam_questions: "Đề cương / Ngân hàng câu hỏi",
  textbook_monograph: "Giáo trình / Chuyên khảo lý thuyết",
  lecture_slides: "Slide bài giảng tóm tắt",
  stem_technical: "Tài liệu Kỹ thuật / Công thức & Code",
  policy_handbook: "Quy chế / Hướng dẫn thủ tục",
  study_notes: "Ghi chú ôn tập cô đọng",
};

const ROLE_LABEL_VI: Record<SalienceRoleSlug, string> = {
  trap_exception: "Bẫy & Ngoại lệ",
  law_rule: "Điều luật & Quy tắc",
  formula_mechanism: "Công thức & Cơ chế",
  definition: "Định nghĩa cốt lõi",
  action_step: "Bước thực hành",
  boilerplate: "Câu xã giao (Lọc)",
};

export interface SalientHighlightItem {
  text: string;
  role: SalienceRoleSlug;
  roleLabelVi: string;
  utilityScore: number;
  unitIndex: number;
  unitLabel: string;
}

export interface DocBrainNetDiagnosticReport {
  modelName: string;
  version: string;
  inferenceMs: number;
  domainSlug: string;
  domainLabelVi: string;
  domainIcon: string;
  domainConfidencePct: number;
  entropy: number;
  isOodNoise: boolean;
  topDomains: { slug: string; label: string; icon: string; pct: number }[];
  archetypeSlug: DocArchetypeSlug;
  archetypeLabelVi: string;
  archetypeConfidencePct: number;
  totalSentencesScanned: number;
  boilerplateRatioPct: number;
  roleCounts: { role: SalienceRoleSlug; label: string; count: number; pct: number }[];
  topHighlights: SalientHighlightItem[];
}

export function diagnoseDocumentWithDocBrainNet(
  title: string,
  units: ParsedUnit[],
): DocBrainNetDiagnosticReport {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const nUnits = Math.max(1, units.length);
  const totalChars = units.reduce((acc, u) => acc + u.text.length, 0);
  const avgChars = totalChars / nUnits;
  const slideCount = units.filter((u) => /^Slide\s+\d+/i.test(u.label)).length;
  const sampleBody = units
    .slice(0, 8)
    .map((u) => u.text.slice(0, 1200))
    .join("\n");
  const combinedSample = `${title}\n${sampleBody}`;

  const macro = predictDocBrainMacro(combinedSample, {
    unitCount: nUnits,
    avgChars,
    slideRatio: slideCount / nUnits,
  });

  const counts: Record<SalienceRoleSlug, number> = {
    trap_exception: 0,
    law_rule: 0,
    formula_mechanism: 0,
    definition: 0,
    action_step: 0,
    boilerplate: 0,
  };
  const candidates: SalientHighlightItem[] = [];
  let scanned = 0;

  // Evenly sample up to 160 sentences across the entire document so first, middle, and final pages are represented
  const step = Math.max(1, Math.floor(units.length / 24));
  for (let uIdx = 0; uIdx < units.length && scanned < 160; uIdx += step) {
    const unit = units[uIdx]!;
    const sents = unit.text
      .split(/\n+/)
      .flatMap((ln) => splitSentences(ln))
      .map((s) => s.trim())
      .filter((s) => s.length >= 26 && s.length <= 280);
    for (const sent of sents.slice(0, 10)) {
      if (scanned >= 160) break;
      const pred = predictDocBrainSalience(sent);
      counts[pred.role]++;
      scanned++;
      if (pred.role !== "boilerplate" && !/^[A-D][.):]\s/.test(sent)) {
        candidates.push({
          text: sent,
          role: pred.role,
          roleLabelVi: ROLE_LABEL_VI[pred.role],
          utilityScore: pred.utilityScore,
          unitIndex: unit.index,
          unitLabel: unit.label,
        });
      }
    }
  }

  candidates.sort((a, b) => b.utilityScore - a.utilityScore);
  const topHighlights: SalientHighlightItem[] = [];
  const seenPrefixes = new Set<string>();
  for (const cand of candidates) {
    const key = foldTextAscii(cand.text).slice(0, 42);
    if (!seenPrefixes.has(key)) {
      seenPrefixes.add(key);
      topHighlights.push(cand);
      if (topHighlights.length >= 3) break;
    }
  }

  const totalS = Math.max(1, scanned);
  const roleOrder: SalienceRoleSlug[] = [
    "law_rule",
    "trap_exception",
    "definition",
    "formula_mechanism",
    "action_step",
    "boilerplate",
  ];
  const roleCounts = roleOrder.map((r) => ({
    role: r,
    label: ROLE_LABEL_VI[r],
    count: counts[r],
    pct: Math.round((counts[r] / totalS) * 100),
  }));

  const topDomains = Object.entries(macro.domainProbabilities)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([slug, prob]) => ({
      slug,
      label: DOMAIN_META_VI[slug]?.label ?? slug,
      icon: DOMAIN_META_VI[slug]?.icon ?? "🏷️",
      pct: Math.round(prob * 1000) / 10,
    }));

  const domMeta = DOMAIN_META_VI[macro.domain] ?? DOMAIN_META_VI.khac!;
  const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;

  return {
    modelName: weightsBundle.model_name,
    version: weightsBundle.version,
    inferenceMs: Math.max(0.2, Math.round(elapsed * 10) / 10),
    domainSlug: macro.domain,
    domainLabelVi: domMeta.label,
    domainIcon: domMeta.icon,
    domainConfidencePct: Math.round(macro.domainProbability * 1000) / 10,
    entropy: macro.domainEntropy,
    isOodNoise: macro.isOodNoise,
    topDomains,
    archetypeSlug: macro.archetype,
    archetypeLabelVi: ARCHETYPE_LABEL_VI[macro.archetype],
    archetypeConfidencePct: Math.round(macro.archetypeProbability * 1000) / 10,
    totalSentencesScanned: scanned,
    boilerplateRatioPct: Math.round((counts.boilerplate / totalS) * 100),
    roleCounts,
    topHighlights,
  };
}
