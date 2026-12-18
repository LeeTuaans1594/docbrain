import rerankerWeights from "./reranker-weights.json";
import { foldText } from "./retrieval";

const STOPWORDS = new Set(
  (
    "la cua gi va cac nhung co khong duoc trong cho voi mot nay do thi ma de nao sao nhu the bang " +
    "bao nhieu hay ve den khi theo tai lieu xin hoi giai thich " +
    "the is are a an of what to in and or how why which who for on by with be does do " +
    "explain clearly summarize please can could would should about from according"
  ).split(" "),
);

function tokenizeContent(s: string): string[] {
  const raw = foldText(s).match(/[a-z0-9]+/g) ?? [];
  return raw.filter((t) => /\d/.test(t) || (t.length > 1 && !STOPWORDS.has(t)));
}

const AGE_Q_RE = /\b(bao nhieu tuoi|may tuoi|do tuoi|tuoi|how old|minimum age|what age)\b/;
const AGE_P_RE = /\b(\d{1,2}\s*tuoi|\d{1,2}\s*years?\s*old|du\s+\d{1,2}\s*tuoi)\b/;

const LAW_Q_RE = /\b(dieu may|dieu nao|khoan nao|luat nao|nghi dinh|theo quy dinh|which article|section|statute)\b/;
const LAW_P_RE = /\b(dieu\s+\d+|khoan\s+\d+|nghi\s+dinh\s+\d+|luat\s+[a-z]|article\s+\d+|clause\s+\d+)\b/;

const TIME_Q_RE = /\b(nam nao|khi nao|bao lau|thoi han|thoi gian|when|what year|how long|deadline)\b/;
const TIME_P_RE = /\b(nam\s+\d{4}|(19|20)\d{2}|\d+\s*(ngay|thang|gio|phut|days?|months?|hours?|years?))\b/;

const FORM_Q_RE = /\b(cong thuc|do phuc tap|cach tinh|phuong trinh|ham|cu phap|formula|complexity|equation|calculate)\b/;
const FORM_P_RE = /(=|o\(log|o\(n|sqrt|sum|det\(|npv|irr|roe|softmax|lambda|delta|\^)/;

const DEF_Q_RE = /\b(la gi|khai niem|dinh nghia|ban chat|what is|define|definition of|meaning of)\b/;
const DEF_P_RE = /\b(la\s+mot|la\s+qua\s+trinh|la\s+su|duoc\s+dinh\s+nghia|khai\s+niem|is\s+defined\s+as|refers\s+to|means)\b/;

/**
 * Extracts the exact 10 bounded [0, 1] interaction features trained in `ml/src/autonomous_study_models.py`.
 */
export function extractRerankerFeatures(question: string, heading: string, passage: string): number[] {
  const qf = foldText(question);
  const hf = foldText(heading);
  const pf = foldText(passage);

  const qToks = tokenizeContent(question);
  if (qToks.length === 0) return new Array<number>(10).fill(0);

  const hToks = new Set(tokenizeContent(heading));
  const pToksList = tokenizeContent(passage);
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
    let matchedNums = 0;
    for (const num of qNums) if (pNums.has(num)) matchedNums++;
    numberCodeMatch = matchedNums / qNums.size;
  }

  const combinedP = `${hf} ${pf}`;
  const ageAff = AGE_Q_RE.test(qf) && AGE_P_RE.test(combinedP) ? 1 : 0;
  const lawAff = LAW_Q_RE.test(qf) && LAW_P_RE.test(combinedP) ? 1 : 0;
  const timeAff = TIME_Q_RE.test(qf) && TIME_P_RE.test(combinedP) ? 1 : 0;
  const formAff = FORM_Q_RE.test(qf) && FORM_P_RE.test(passage.toLowerCase()) ? 1 : 0;
  const defAff = DEF_Q_RE.test(qf) && DEF_P_RE.test(combinedP) ? 1 : 0;

  const infoDensity = pToksList.length >= 6 ? Math.min(1, pToksList.length / 35) : 0.15;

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
  ];
}

/**
 * M2 (`DocBrain-AnswerType-Reranker`): Predicts calibrated relevance probability P(relevant | q, chunk)
 * in <0.05ms with 0 API tokens using trained Logistic Regression weights (`reranker-weights.json`).
 */
export function predictPairRelevance(question: string, heading: string, passage: string): number {
  const feats = extractRerankerFeatures(question, heading, passage);
  let logit = rerankerWeights.intercept;
  for (let i = 0; i < feats.length; i++) {
    logit += (rerankerWeights.coef[i] ?? 0) * feats[i]!;
  }
  return 1 / (1 + Math.exp(-logit));
}

