import "server-only";
import type { z } from "zod";
import { EMBEDDING_DIM, type EmbedTask, type LlmPort, type TextGenRequest } from "@/server/ports/llm";
import { NOT_FOUND, parseQaPrompt } from "@/features/chat/prompts";
import { keywordScore } from "@/features/chat/retrieval";
import { splitSentences } from "@/features/documents/chunker";

/** FNV-1a 32-bit hash. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic "hashing trick" bag-of-words embedding. Not semantic, but texts
 * sharing words get similar vectors — enough to exercise retrieval in mock mode.
 */
export function hashEmbed(text: string, dim = EMBEDDING_DIM): number[] {
  const v = new Array<number>(dim).fill(0);
  const tokens = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const t of tokens) {
    const h = fnv1a(t);
    v[h % dim] += h & 1 ? 1 : -1;
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

/**
 * Mock LLM: deterministic, grounded answers built from the best-matching passage,
 * so E2E tests can assert citations without API keys (ADR 0005).
 */
export class MockLlm implements LlmPort {
  readonly name = "mock";

  async embed(texts: string[], _task: EmbedTask) {
    void _task;
    return texts.map((t) => hashEmbed(t));
  }

  async *streamText(req: TextGenRequest): AsyncIterable<string> {
    const { question, passages } = parseQaPrompt(req.prompt);
    const best = passages
      .map((p) => ({ p, s: keywordScore(question, p.content) }))
      .sort((a, b) => b.s - a.s)[0];
    const answer =
      !best || best.s === 0
        ? NOT_FOUND
        : `Theo tài liệu: ${splitSentences(best.p.content.replace(/\n+/g, " "))[0] ?? best.p.content} [S${best.p.sid}]`;
    for (const word of answer.split(/(?<= )/)) {
      await new Promise((r) => setTimeout(r, 5));
      yield word;
    }
  }

  async generateJson<T>(req: TextGenRequest, schema: z.ZodType<T>): Promise<T> {
    const { passages } = parseQaPrompt(req.prompt);
    const list = passages.length > 0 ? passages : [{ sid: 1, label: "Trang 1", content: "Nội dung mẫu." }];
    const countMatch = req.prompt.match(/(?:SỐ CÂU|QUESTION COUNT):\s*(\d+)/);
    if (countMatch) {
      const count = Number(countMatch[1]);
      const questions = Array.from({ length: count }, (_, i) => {
        const p = list[i % list.length];
        const firstSentence = splitSentences(p.content.replace(/\n+/g, " "))[0] ?? p.content.slice(0, 120);
        return {
          question: `Câu ${i + 1}: Nội dung nào được nêu ở ${p.label}?`,
          options: [
            firstSentence.slice(0, 120),
            "Phương án gây nhiễu A (không có trong tài liệu)",
            "Phương án gây nhiễu B (không có trong tài liệu)",
            "Phương án gây nhiễu C (không có trong tài liệu)",
          ],
          correctIndex: 0,
          explanation: `Theo ${p.label}: ${firstSentence}`,
          sourceId: p.sid,
        };
      });
      return schema.parse({ questions });
    }
    if (req.prompt.includes("YÊU CẦU SO SÁNH ĐA TÀI LIỆU")) {
      return schema.parse({
        summary: "Bảng đối chiếu tự động các điểm chung và khác biệt cốt lõi giữa các tài liệu đã chọn.",
        rows: [
          {
            dimension: "Mục tiêu & Phạm vi",
            cells: [
              { docIndex: 1, content: "Tập trung vào nền tảng lý thuyết cơ bản.", unitIndex: 1 },
              { docIndex: 2, content: "Nhấn mạnh quy trình triển khai thực tế.", unitIndex: 1 },
            ],
          },
        ],
      });
    }
    if (req.prompt.includes("YÊU CẦU CHẤM FEYNMAN") || req.prompt.includes("FEYNMAN EVALUATION REQUEST")) {
      return schema.parse({
        score: 82,
        strengths: ["Nêu đúng bản chất chính của khái niệm theo tài liệu."],
        missingGaps: ["Có thể bổ sung thêm ví dụ minh họa cụ thể."],
        feedback: "Bạn đã nắm vững ý cốt lõi, diễn đạt rõ ràng!",
      });
    }
    if (req.prompt.startsWith("EXAM_MARKED_EXPLAIN")) {
      const ids = [...req.prompt.matchAll(/ID=(\d+)/g)].map((m) => Number(m[1]));
      return schema.parse({
        items: ids.map((id) => ({
          id,
          domainBasis: "Căn cứ trực tiếp theo quy định/kiến thức chuẩn của học phần.",
          explanation: "Đáp án khớp với tài liệu gốc và quy tắc môn học.",
        })),
      });
    }
    if (req.prompt.startsWith("EXAM_SOLVE_BATCH")) {
      const ids = [...req.prompt.matchAll(/ID=(\d+)/g)].map((m) => Number(m[1]));
      return schema.parse({
        items: ids.map((id) => ({
          id,
          domainBasis: "Căn cứ lý thuyết cốt lõi của môn học.",
          correctIndices: [0],
          explanation: "Phương án A phù hợp với quy tắc đã nêu.",
          confidence: "high",
        })),
      });
    }
    if (req.prompt.startsWith("EXAM_ESSAY_RUBRIC")) {
      const ids = [...req.prompt.matchAll(/ID=(\d+)/g)].map((m) => Number(m[1]));
      return schema.parse({
        essays: ids.map((id) => ({
          id,
          rubricPoints: ["Trình bày đúng khái niệm trọng tâm.", "Phân tích biện pháp và liên hệ thực tế."],
          sampleAnswer: "Bài làm mẫu trình bày đầy đủ khái niệm, nội dung cốt lõi và liên hệ thực tiễn.",
        })),
      });
    }
    if (req.prompt.includes("YÊU CẦU KHÁI NIỆM CỐT LÕI") || req.prompt.includes("CORE CONCEPTS REQUEST")) {
      const concepts = list.map((p, i) => {
        const firstSentence = splitSentences(p.content.replace(/\n+/g, " "))[0] ?? p.content.slice(0, 140);
        return {
          title: `Khái niệm cốt lõi ${i + 1} (${p.label})`,
          importance: i === 0 ? "core" : "supporting",
          takeaway: firstSentence.slice(0, 180),
          detailBullets: [firstSentence.slice(0, 160)],
          selfCheckQuestion: `Hãy trình bày bản chất của khái niệm ở ${p.label}?`,
          sourceId: p.sid,
        };
      });
      return schema.parse({
        summaryLine: `Tổng hợp ${concepts.length} khái niệm trọng tâm từ tài liệu.`,
        concepts,
      });
    }
    if (req.prompt.includes("YÊU CẦU FLASHCARD") || req.prompt.includes("FLASHCARD REQUEST")) {
      const cards = list.map((p, i) => {
        const firstSentence = splitSentences(p.content.replace(/\n+/g, " "))[0] ?? p.content.slice(0, 120);
        return {
          front: `Thẻ ${i + 1}: Khái niệm chính ở ${p.label} là gì?`,
          back: firstSentence.slice(0, 160),
          sourceId: p.sid,
        };
      });
      return schema.parse({ cards });
    }
    if (req.prompt.includes("YÊU CẦU TỪ ĐIỂN THUẬT NGỮ") || req.prompt.includes("GLOSSARY REQUEST")) {
      const terms = list.map((p, i) => {
        const firstSentence = splitSentences(p.content.replace(/\n+/g, " "))[0] ?? p.content.slice(0, 120);
        return {
          term: `Thuật ngữ ${i + 1} (${p.label})`,
          translation: `Term ${i + 1}`,
          definition: firstSentence.slice(0, 160),
          sourceId: p.sid,
        };
      });
      return schema.parse({ terms });
    }
    if (req.prompt.includes("YÊU CẦU SƠ ĐỒ TƯ DUY") || req.prompt.includes("MINDMAP REQUEST")) {
      const branches = list.map((p) => {
        const sents = splitSentences(p.content.replace(/\n+/g, " "));
        return {
          title: p.label,
          summary: sents[0] ?? p.content.slice(0, 120),
          sourceId: p.sid,
          children: [
            {
              label: (sents[1] ?? sents[0] ?? p.content).slice(0, 80),
              sourceId: p.sid,
            },
          ],
        };
      });
      return schema.parse({
        rootTitle: "Sơ đồ tổng quan tài liệu",
        branches,
      });
    }
    const bullets = list.map((p) => {
      const sents = splitSentences(p.content.replace(/\n+/g, " "));
      return {
        heading: p.label,
        body: sents.slice(0, 2).join(" ") || p.content.slice(0, 160),
        sourceId: p.sid,
      };
    });
    return schema.parse({
      overview: `Tài liệu gồm ${list.length} phần chính: ${bullets[0]?.body ?? ""}`,
      bullets,
    });
  }
}
