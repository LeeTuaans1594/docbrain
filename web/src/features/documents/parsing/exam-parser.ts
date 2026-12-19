import type {
  ExtractedEssayItem,
  ExtractedExamBank,
  ExtractedMcqItem,
  ParsedUnit,
} from "../types";
import {
  STYLE_BOLD,
  STYLE_COLOR,
  STYLE_HIGHLIGHT,
  STYLE_UNDERLINE,
  type StyledParagraph,
} from "./docx-xml-parser";

interface RawOptionSlice {
  letterIdx: number;
  text: string;
  flags: Uint8Array;
  /** Formatting flags on the option prefix itself (`A.`, `B.`, `(C)`) for prefix-only marked exams. */
  markerFlags?: Uint8Array;
  inlineMarked: boolean;
}

const SECTION_HEADING_RE =
  /^(?:(?:bài|chương|phần|chủ\s*đề|chuyên\s*đề|mục|part|section|module)\s+[\divxlcdm]+\b.*|(?:I|II|III|IV|V|VI)[.)\s:]+\s*(?:trắc\s*nghiệm|tự\s*luận|multiple\s*choice|essay)\b.*|(?:phần\s+)?(?:trắc\s*nghiệm|tự\s*luận)\b.*)$/i;

const ANSWER_KEY_HEADING_RE =
  /^(?:bảng\s+đáp\s+án|đáp\s+án(?:\s+tham\s+khảo|\s+trắc\s+nghiệm)?|hướng\s+dẫn\s+chấm|answer\s+key|answers)\b[:.]?\s*(.*)$/i;

const EXPLICIT_Q_RE =
  /^\s*(?:câu\s*(?:hỏi)?|question|q)\s*(\d{1,3})\s*(?:\(([^)]{1,24})\))?\s*(?:[.:)\-–]+|\s+)\s*([\s\S]*)$/i;

const NUMBERED_Q_RE = /^\s*(\d{1,3})\s*[.)]\s+([\s\S]{4,})$/;

const TRAILING_PASSAGE_RE =
  /^(?:questions?\s+\d+\s*[-–]\s*\d+\s+refer|refer\s+to\s+the\s+following|đọc\s+đoạn\s+(?:văn|thông\s+tin)\s+sau|dựa\s+vào\s+thông\s+tin)/i;

const END_FOOTER_RE = /^[-–—*_\s]*(?:hết|the\s+end|end\s+of\s+test)[-–—*_\s.!]*$/i;

function shortSectionName(section?: string): string | undefined {
  if (!section) return undefined;
  const clean = section.replace(/^Mục\s+\d+:\s*/i, "").trim();
  const m = clean.match(/^((?:bài|chương|phần|chuyên\s*đề|chủ\s*đề|part|section)\s+[\divxlcdm]+)\b/i);
  if (m) return m[1]!.replace(/\s+/g, " ").trim();
  if (/tự\s*luận/i.test(clean)) return "Tự luận";
  return clean.length <= 24 ? clean : `${clean.slice(0, 22).trim()}…`;
}

function extractLeadingPoints(text: string): { points?: string; rest: string } {
  const m = text.match(/^\(\s*(\d+(?:[.,]\d+)?\s*(?:đ|điểm|pts?|points?))\s*\)\s*[.:)\-–]?\s*([\s\S]*)$/i);
  if (!m) return { rest: text };
  return { points: m[1]!.trim(), rest: m[2]!.trim() };
}

function extractTrailingPoints(text: string): { points?: string; rest: string } {
  const m = text.match(/^([\s\S]+?)\s*\(\s*(\d+(?:[.,]\d+)?\s*(?:đ|điểm|pts?|points?))\s*\)\s*\.?\s*$/i);
  if (!m) return { rest: text };
  return { points: m[2]!.trim(), rest: m[1]!.trim() };
}

function concatFlags(a: Uint8Array, sepLen: number, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + sepLen + b.length);
  out.set(a, 0);
  out.set(b, a.length + sepLen);
  return out;
}

function sliceTrimmed(text: string, flags: Uint8Array, start: number, end: number): {
  text: string;
  flags: Uint8Array;
} {
  let s = Math.max(0, start);
  let e = Math.min(text.length, end);
  while (s < e && /\s/.test(text[s]!)) s++;
  while (e > s && /\s/.test(text[e - 1]!)) e--;
  return {
    text: text.slice(s, e).replace(/\t+/g, " "),
    // Note: if tabs inside an option body are collapsed, keep per-char flags aligned before collapsing
    flags: flags.subarray(s, e),
  };
}

interface OptionMarkerHit {
  markerStart: number;
  bodyStart: number;
  letterIdx: number;
  inlineMarked: boolean;
}

/**
 * Finds option markers (`A.`, `B)`, `(C)`, `*A.`, `[x] B.`) inside a paragraph, including
 * horizontal `<w:tab/>`-separated options AND glued options where mammoth/PDF stripped tabs (`14 tuổiB. 16 tuổi`).
 */
function findOptionMarkers(text: string, minNextLetterIdx: number): OptionMarkerHit[] {
  const hits: OptionMarkerHit[] = [];
  let expectedMin = minNextLetterIdx;

  const re = /(?:(\*|✓|✔|\[x\])\s*)?(?:\(([A-Fa-f])\)|([A-Fa-f])[.)])(\s*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const markerStart = m.index;
    const inlineMarker = Boolean(m[1]);
    const rawLetter = m[2] ?? m[3] ?? "";
    const trailingSpace = m[4] ?? "";
    const upper = rawLetter.toUpperCase();
    const letterIdx = upper.charCodeAt(0) - 65;
    if (letterIdx < 0 || letterIdx > 5) continue;

    // Boundary validation so abbreviations like "U.S.A." or person names like "Bạn B." are never split
    const before = text.slice(0, markerStart);
    const atLineStart = /^\s*$/.test(before) || /[\n\t]\s*$/.test(before) || /\s{2,}$/.test(before);
    const afterQuestionEnd = /[?:!]\s*$/.test(before);
    const singleSpaceSequential =
      expectedMin >= 1 &&
      letterIdx === expectedMin &&
      rawLetter === upper &&
      trailingSpace.length >= 1 &&
      /\S\s+$/.test(before) &&
      !/\b(?:Văn|Thị|Ông|Bà|Anh|Chị|Bạn|Chú|Cô|Bác|Mr|Ms|Mrs|Dr)\s+$/i.test(before);
    const gluedAfterWord =
      rawLetter === upper && // glued mid-line markers must be uppercase A-F
      trailingSpace.length >= 1 &&
      (/(?:[\p{Ll}\d%)"”?!;:])$/u.test(before) ||
        /(?:[\p{L}\d]{2})$/u.test(before) ||
        /(?:[\p{L}\d]{2}\.)$/u.test(before));

    if (!atLineStart && !afterQuestionEnd && !singleSpaceSequential && !gluedAfterWord) continue;
    // Require space after `A.` unless followed by digit/parenthesis/quote or tab
    const nextCh = text[m.index + m[0].length] ?? "";
    if (!trailingSpace && !atLineStart && !/[\t"“(0-9]/.test(nextCh)) continue;

    // Enforce monotonic option progression starting at A (0)
    if (expectedMin === 0) {
      if (letterIdx !== 0) continue;
    } else if (letterIdx < expectedMin || letterIdx > expectedMin + 1) {
      continue;
    }

    hits.push({
      markerStart,
      bodyStart: m.index + m[0].length,
      letterIdx,
      inlineMarked: inlineMarker,
    });
    expectedMin = letterIdx + 1;
  }

  return hits;
}

function detectMarkedOptionIndices(options: RawOptionSlice[]): {
  indices?: number[];
  signal?: ExtractedMcqItem["sourceSignal"];
} {
  if (options.length < 2) return {};

  const inline = options
    .map((o, idx) => (o.inlineMarked ? idx : -1))
    .filter((idx) => idx >= 0);
  if (inline.length >= 1 && inline.length < options.length) {
    return { indices: inline, signal: "inline_marker" };
  }

  const stats = options.map((opt) => {
    let n = 0;
    let hl = 0;
    let col = 0;
    let ul = 0;
    let bd = 0;
    // Walk raw flags (aligned with raw slice before tab normalization)
    for (let i = 0; i < opt.flags.length; i++) {
      const f = opt.flags[i]!;
      // Ignore whitespace characters when computing formatting coverage ratio
      const ch = opt.text[i];
      if (ch !== undefined && /\s/.test(ch)) continue;
      n++;
      if (f & STYLE_HIGHLIGHT) hl++;
      if (f & STYLE_COLOR) col++;
      if (f & STYLE_UNDERLINE) ul++;
      if (f & STYLE_BOLD) bd++;
    }
    const denom = Math.max(n, 1);
    return {
      highlight: hl / denom,
      color: col / denom,
      underline: ul / denom,
      bold: bd / denom,
    };
  });

  const channels: {
    key: keyof (typeof stats)[number];
    high: number;
    low: number;
    signal: NonNullable<ExtractedMcqItem["sourceSignal"]>;
  }[] = [
    { key: "highlight", high: 0.45, low: 0.15, signal: "highlight" },
    { key: "color", high: 0.45, low: 0.15, signal: "color" },
    { key: "underline", high: 0.5, low: 0.15, signal: "underline" },
    { key: "bold", high: 0.55, low: 0.2, signal: "bold" },
  ];

  for (const ch of channels) {
    const winners: number[] = [];
    let losers = 0;
    for (let i = 0; i < stats.length; i++) {
      const val = stats[i]![ch.key];
      if (val >= ch.high) winners.push(i);
      if (val <= ch.low) losers++;
    }
    if (winners.length >= 1 && winners.length < options.length && losers >= 1) {
      return { indices: winners, signal: ch.signal };
    }
  }

  // Second pass: prefix-only formatting (e.g. teacher bolded/reddened/underlined ONLY `B.` while body text is normal)
  const prefixStats = options.map((opt) => {
    const mf = opt.markerFlags;
    if (!mf || mf.length === 0) return { highlight: 0, color: 0, underline: 0, bold: 0 };
    let hl = 0;
    let col = 0;
    let ul = 0;
    let bd = 0;
    for (let i = 0; i < mf.length; i++) {
      const f = mf[i]!;
      if (f & STYLE_HIGHLIGHT) hl++;
      if (f & STYLE_COLOR) col++;
      if (f & STYLE_UNDERLINE) ul++;
      if (f & STYLE_BOLD) bd++;
    }
    const denom = Math.max(mf.length, 1);
    return { highlight: hl / denom, color: col / denom, underline: ul / denom, bold: bd / denom };
  });

  for (const ch of channels) {
    const winners: number[] = [];
    let losers = 0;
    for (let i = 0; i < prefixStats.length; i++) {
      const val = prefixStats[i]![ch.key];
      if (val >= 0.4) winners.push(i);
      if (val <= 0.1) losers++;
    }
    if (winners.length >= 1 && winners.length < options.length && losers >= 1) {
      return { indices: winners, signal: ch.signal };
    }
  }

  return {};
}

function parseAnswerKeyPairs(lines: string[]): Map<number, number[]> {
  const map = new Map<number, number[]>();
  const joined = lines.join("\n");
  // Matches "1.A", "1-B", "Câu 1: C, D", "1 | A", "2) D"
  const re = /(?:câu\s*)?(\d{1,3})\s*(?:[.:)\-–|]+|\s+)\s*([A-F](?:\s*[,;/]\s*[A-F])*)(?=$|[\s|;,.]|\d)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(joined)) !== null) {
    const qNum = Number(m[1]);
    const letters = m[2]!
      .toUpperCase()
      .split(/[,;/]/)
      .map((s) => s.trim())
      .filter((s) => /^[A-F]$/.test(s))
      .map((s) => s.charCodeAt(0) - 65);
    if (qNum > 0 && letters.length > 0 && !map.has(qNum)) {
      map.set(qNum, letters);
    }
  }
  return map;
}

/**
 * Extracts structured MCQs (with multi-answer + differential formatting detection) and Essay items
 * from styled OpenXML paragraphs (or plain units converted via `extractExamBankFromPlainUnits`).
 */
export function extractExamBankFromParagraphs(paragraphs: StyledParagraph[]): ExtractedExamBank | undefined {
  if (paragraphs.length === 0) return undefined;

  // Check whether the document contains option markers so bare "1. ..." lines in prose aren't misread as MCQs
  const optionLineCount = paragraphs.filter((p) => /(?:^|[\t\n]|\s{2,})(?:\([A-D]\)|[A-D][.)])\s*\S/.test(p.text)).length;
  const allowNumberedStems = optionLineCount >= 3;

  interface QuestionBlock {
    questionNumber: number;
    points?: string;
    stemFirstText: string;
    stemFirstFlags: Uint8Array;
    extraParas: StyledParagraph[];
    section?: string;
    inEssaySection: boolean;
    unitIndex: number;
  }

  const blocks: QuestionBlock[] = [];
  const answerKeyLines: string[] = [];
  let currentSection: string | undefined;
  let inEssaySection = false;
  let inAnswerKeySection = false;
  let currentBlock: QuestionBlock | null = null;

  const flushBlock = () => {
    if (currentBlock) {
      blocks.push(currentBlock);
      currentBlock = null;
    }
  };

  for (const p of paragraphs) {
    const clean = p.text.replace(/\s+/g, " ").trim();
    if (!clean || END_FOOTER_RE.test(clean)) continue;

    const ansKeyMatch = clean.match(ANSWER_KEY_HEADING_RE);
    if (ansKeyMatch && clean.length <= 120) {
      flushBlock();
      inAnswerKeySection = true;
      if (ansKeyMatch[1]?.trim()) answerKeyLines.push(ansKeyMatch[1].trim());
      continue;
    }

    if (inAnswerKeySection) {
      if (p.isHeading && !ANSWER_KEY_HEADING_RE.test(clean)) {
        inAnswerKeySection = false;
      } else {
        answerKeyLines.push(clean);
        continue;
      }
    }

    // Section heading transition
    const isExplicitQ = EXPLICIT_Q_RE.test(clean);
    if (!isExplicitQ && (p.isHeading || (!p.isTableRow && clean.length <= 140 && SECTION_HEADING_RE.test(clean)))) {
      flushBlock();
      currentSection = clean;
      if (/\b(?:tự\s*luận|essay)\b/i.test(clean)) {
        inEssaySection = true;
      } else if (/\b(?:trắc\s*nghiệm|multiple\s*choice)\b/i.test(clean)) {
        inEssaySection = false;
      }
      continue;
    }

    // Question stem start?
    const expMatch = p.text.match(EXPLICIT_Q_RE);
    const numMatch = !expMatch && allowNumberedStems && !p.isTableRow ? p.text.match(NUMBERED_Q_RE) : null;

    if (expMatch || numMatch) {
      flushBlock();
      const qNum = Number(expMatch ? expMatch[1] : numMatch![1]);
      let points = expMatch?.[2]?.trim();
      const rawRest = expMatch ? expMatch[3]! : numMatch![2]!;
      const restOffset = p.text.length - rawRest.length;
      const restFlags = p.flags.subarray(restOffset);

      const leadPts = extractLeadingPoints(rawRest.trimStart());
      if (!points && leadPts.points) points = leadPts.points;

      const finalOffset = p.text.indexOf(leadPts.rest, restOffset);
      const safeOffset = finalOffset >= 0 ? finalOffset : restOffset;

      currentBlock = {
        questionNumber: qNum,
        points,
        stemFirstText: p.text.slice(safeOffset),
        stemFirstFlags: restFlags.subarray(Math.max(0, safeOffset - restOffset)),
        extraParas: [],
        section: currentSection,
        inEssaySection,
        unitIndex: p.unitIndex || 1,
      };
      continue;
    }

    if (currentBlock) {
      currentBlock.extraParas.push(p);
    }
  }
  flushBlock();

  if (blocks.length === 0) return undefined;

  // Determine whether question numbers reset across sections (e.g. Bài 4 Câu 1, Bài 5 Câu 1)
  const seenNumbers = new Set<number>();
  let hasDuplicateQuestionNumbers = false;
  for (const b of blocks) {
    if (seenNumbers.has(b.questionNumber)) {
      hasDuplicateQuestionNumbers = true;
      break;
    }
    seenNumbers.add(b.questionNumber);
  }

  const mcqs: ExtractedMcqItem[] = [];
  const essays: ExtractedEssayItem[] = [];

  for (const b of blocks) {
    const stemParts: string[] = [];
    const options: RawOptionSlice[] = [];

    // 1. Check if options start right inside the stem paragraph
    const stemHits = findOptionMarkers(b.stemFirstText, 0);
    if (stemHits.length > 0) {
      const stemOnly = b.stemFirstText.slice(0, stemHits[0]!.markerStart).replace(/\s+/g, " ").trim();
      if (stemOnly) stemParts.push(stemOnly);
      for (let i = 0; i < stemHits.length; i++) {
        const hit = stemHits[i]!;
        const end = i + 1 < stemHits.length ? stemHits[i + 1]!.markerStart : b.stemFirstText.length;
        const s = Math.max(0, hit.bodyStart);
        const rawSlice = b.stemFirstText.slice(s, end).trim();
        const startTrim = b.stemFirstText.indexOf(rawSlice, s);
        const flagStart = startTrim >= 0 ? startTrim : s;
        options.push({
          letterIdx: hit.letterIdx,
          text: rawSlice,
          flags: b.stemFirstFlags.subarray(flagStart, flagStart + rawSlice.length),
          markerFlags: b.stemFirstFlags.subarray(hit.markerStart, hit.bodyStart),
          inlineMarked: hit.inlineMarked,
        });
      }
    } else {
      const cleanStem = b.stemFirstText.replace(/\t+/g, " ").trim();
      if (cleanStem) stemParts.push(cleanStem);
    }

    // 2. Scan subsequent paragraphs in this question block for lettered options
    let stopOptionAppend = false;
    for (const ep of b.extraParas) {
      const epClean = ep.text.replace(/\s+/g, " ").trim();
      if (!epClean) continue;
      if (options.length >= 2 && TRAILING_PASSAGE_RE.test(epClean)) {
        stopOptionAppend = true;
        continue;
      }
      if (stopOptionAppend) continue;

      const nextExpected = options.length > 0 ? options[options.length - 1]!.letterIdx + 1 : 0;
      const hits = findOptionMarkers(ep.text, nextExpected);
      if (hits.length > 0) {
        const leading = ep.text.slice(0, hits[0]!.markerStart).trim();
        if (leading) {
          if (options.length === 0) stemParts.push(leading);
          else {
            const last = options[options.length - 1]!;
            const leadSlice = sliceTrimmed(ep.text, ep.flags, 0, hits[0]!.markerStart);
            last.text = `${last.text} ${leadSlice.text}`;
            last.flags = concatFlags(last.flags, 1, leadSlice.flags);
          }
        }
        for (let i = 0; i < hits.length; i++) {
          const hit = hits[i]!;
          const end = i + 1 < hits.length ? hits[i + 1]!.markerStart : ep.text.length;
          const s = Math.max(0, hit.bodyStart);
          const rawSlice = ep.text.slice(s, end).trim();
          const startTrim = ep.text.indexOf(rawSlice, s);
          const flagStart = startTrim >= 0 ? startTrim : s;
          options.push({
            letterIdx: hit.letterIdx,
            text: rawSlice,
            flags: ep.flags.subarray(flagStart, flagStart + rawSlice.length),
            markerFlags: ep.flags.subarray(hit.markerStart, hit.bodyStart),
            inlineMarked: hit.inlineMarked,
          });
        }
      } else if (options.length === 0) {
        stemParts.push(ep.text.replace(/\t+/g, " ").trim());
      } else {
        const last = options[options.length - 1]!;
        const trimmed = sliceTrimmed(ep.text, ep.flags, 0, ep.text.length);
        last.text = `${last.text}\n${trimmed.text}`;
        last.flags = concatFlags(last.flags, 1, trimmed.flags);
      }
    }

    // 3. Unlettered options fallback (e.g. DE CUONG QP10 Bài 6 Câu 13 where A./C./D. prefixes were omitted)
    if (!b.inEssaySection && options.length < 2 && b.extraParas.length >= 3 && b.extraParas.length <= 5) {
      const candidateParas = b.extraParas.filter((p) => {
        const t = p.text.trim();
        return t.length >= 1 && t.length <= 280 && !TRAILING_PASSAGE_RE.test(t);
      });
      if (candidateParas.length >= 3 && candidateParas.length === b.extraParas.length) {
        options.length = 0;
        // Reset stemParts back to stemFirstText only
        stemParts.length = 0;
        const cleanStem = b.stemFirstText.replace(/\t+/g, " ").trim();
        if (cleanStem) stemParts.push(cleanStem);

        candidateParas.forEach((cp, idx) => {
          const prefixMatch = cp.text.match(/^\s*(\*|✓|✔|\[x\])?\s*(?:\([A-Fa-f]\)|[A-Fa-f][.)])\s*/);
          const bodyOffset = prefixMatch ? prefixMatch[0].length : 0;
          const rawBody = cp.text.slice(bodyOffset).trim();
          const startIdx = cp.text.indexOf(rawBody, bodyOffset);
          const flagStart = startIdx >= 0 ? startIdx : bodyOffset;
          options.push({
            letterIdx: idx,
            text: rawBody,
            flags: cp.flags.subarray(flagStart, flagStart + rawBody.length),
            inlineMarked: Boolean(prefixMatch?.[1]),
          });
        });
      }
    }

    const secShort = shortSectionName(b.section);
    const questionText = stemParts.join("\n").trim();
    if (!questionText) continue;

    if (options.length >= 2 && !b.inEssaySection) {
      const marked = detectMarkedOptionIndices(options);
      const id = mcqs.length + 1;
      const displayLabel =
        hasDuplicateQuestionNumbers && secShort
          ? `${secShort} · Câu ${b.questionNumber}`
          : `Câu ${b.questionNumber}`;

      mcqs.push({
        id,
        questionNumber: b.questionNumber,
        displayLabel,
        section: b.section,
        unitIndex: b.unitIndex,
        question: questionText,
        options: options.map((o) => o.text.replace(/\s+/g, " ").trim()),
        ...(marked.indices ? { sourceCorrectIndices: marked.indices, sourceSignal: marked.signal } : {}),
      });
    } else if (
      b.inEssaySection ||
      Boolean(b.points) ||
      /\b(?:trình\s+bày|phân\s+tích|nêu|giải\s+thích|chứng\s+minh|em\s+hãy|anh\s*\(\s*chị\s*\)\s+hãy|so\s+sánh|liên\s+hệ|viết\s+đoạn)\b/i.test(
        questionText,
      )
    ) {
      const id = essays.length + 1;
      const trailPts = extractTrailingPoints(questionText);
      const finalPoints = b.points ?? trailPts.points;
      const finalPrompt = trailPts.points ? trailPts.rest : questionText;
      const displayLabel =
        secShort && !/tự\s*luận/i.test(secShort)
          ? `${secShort} · Tự luận Câu ${b.questionNumber}`
          : `Tự luận · Câu ${b.questionNumber}`;

      essays.push({
        id,
        questionNumber: b.questionNumber,
        displayLabel,
        section: b.section ?? "Phần Tự luận",
        unitIndex: b.unitIndex,
        prompt: finalPrompt,
        ...(finalPoints ? { points: finalPoints } : {}),
      });
    }
  }

  // Apply trailing Answer Key table to unanswered MCQs when numbering is unique
  if (answerKeyLines.length > 0 && mcqs.length > 0 && !hasDuplicateQuestionNumbers) {
    const keyMap = parseAnswerKeyPairs(answerKeyLines);
    for (const item of mcqs) {
      if (!item.sourceCorrectIndices) {
        const mapped = keyMap.get(item.questionNumber)?.filter((idx) => idx >= 0 && idx < item.options.length);
        if (mapped && mapped.length > 0) {
          item.sourceCorrectIndices = mapped;
          item.sourceSignal = "answer_key";
        }
      }
    }
  }

  // Only treat document as containing an exam bank when there is genuine exam density
  if (mcqs.length < 3 && essays.length < 2 && mcqs.length + essays.length < 3) {
    return undefined;
  }

  const answeredCount = mcqs.filter((m) => (m.sourceCorrectIndices?.length ?? 0) > 0).length;
  return {
    mcqs,
    essays,
    answeredCount,
    unansweredCount: mcqs.length - answeredCount,
  };
}

/**
 * Fallback exam extractor for PDF, Markdown, TXT, PPTX, or already-ingested documents stored as `ParsedUnit[]`.
 */
export function extractExamBankFromPlainUnits(units: ParsedUnit[]): ExtractedExamBank | undefined {
  const paragraphs: StyledParagraph[] = [];
  for (const u of units) {
    const headingTitle = u.label.replace(/^(?:Trang|Mục|Phần|Slide)\s+\d+(?::\s*)?/i, "").trim();
    if (headingTitle) {
      paragraphs.push({
        text: headingTitle,
        flags: new Uint8Array(headingTitle.length),
        isHeading: true,
        isTableRow: false,
        unitIndex: u.index,
      });
    }
    const lines = u.text.split(/\n+/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      paragraphs.push({
        text: line,
        flags: new Uint8Array(line.length),
        isHeading: false,
        isTableRow: line.includes(" | "),
        unitIndex: u.index,
      });
    }
  }
  return extractExamBankFromParagraphs(paragraphs);
}
