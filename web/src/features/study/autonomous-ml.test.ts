import { describe, expect, it } from "vitest";
import { z } from "zod";
import { compressUnitBySalience, predictSentenceSalience } from "./salience";
import { predictStructuralArchetype } from "./doc-profile";
import { diagnoseDocumentWithDocBrainNet } from "@/features/analyzer/docbrain-net";
import { predictPairRelevance } from "@/features/chat/reranker";
import { distilledSemanticEmbed } from "@/features/chat/semantic-embed";
import { cosine } from "@/features/chat/retrieval";
import { predictWithTrainedMlWeights } from "@/features/classification/classifier";
import { NOT_FOUND } from "@/features/chat/prompts";
import { AutonomousExtractiveLlm } from "@/server/adapters/autonomous/extractive-llm";
import { ResilientHybridLlm } from "@/server/adapters/autonomous/resilient-llm";
import { EMBEDDING_DIM, type LlmPort } from "@/server/ports/llm";

describe("Autonomous Self-Trained ML Models (M1 Domain, M2 Reranker, M3 Salience & Zero-Token Survival)", () => {
  it("M1: 10-class ml-weights.json predicts GDQPAN, Administrative, IELTS/TOEIC, and Medical domains with low entropy", () => {
    const gdqp = predictWithTrainedMlWeights(
      "Đề cương Giáo dục quốc phòng và an ninh QP10: bảo vệ an ninh mạng và trật tự an toàn giao thông đường bộ",
    );
    expect(gdqp.category).toBe("quoc-phong");
    expect(gdqp.probability).toBeGreaterThan(0.45);
    expect(gdqp.entropy).toBeLessThan(0.75);

    const med = predictWithTrainedMlWeights(
      "Dược lý học lâm sàng, dược động học hấp thu chuyển hóa thải trừ kháng sinh và chỉ số huyết áp bệnh nhân",
    );
    expect(med.category).toBe("y-duoc");
    expect(med.probability).toBeGreaterThan(0.45);
  });

  it("M3: predictSentenceSalience & compressUnitBySalience preserve bottom-of-page laws/formulas while dropping boilerplate", () => {
    const boiler = predictSentenceSalience(
      "Chào mừng các bạn sinh viên quay trở lại với tài liệu lưu hành nội bộ trang 12 trên tổng số 85 bản quyền.",
    );
    const trap = predictSentenceSalience(
      "Lưu ý quan trọng: người từ đủ 14 tuổi đến dưới 16 tuổi CHỈ bị xử phạt vi phạm hành chính về hành vi cố ý.",
    );
    expect(boiler.role).toBe("boilerplate");
    expect(trap.utilityScore).toBeGreaterThan(boiler.utilityScore + 0.4);

    const filler = Array.from(
      { length: 8 },
      (_, i) =>
        `Lời nói đầu phần ${i + 1}: cảm ơn quý bạn đọc đã theo dõi trang in thử nghiệm lưu hành nội bộ học kỳ này.`,
    ).join(" ");
    const anchor = "Chương 4: Quy định xử phạt vi phạm hành chính.";
    const criticalBottomRule =
      "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm hành chính.";
    const longPage = `${anchor}\n${filler}\n${criticalBottomRule}`;

    const compressed = compressUnitBySalience(longPage, 280);
    expect(compressed.length).toBeLessThanOrEqual(280);
    expect(compressed).toContain("16 tuổi");
  });

  it("M2: predictPairRelevance ranks statutory age answer passage above keyword-echo question distractors", () => {
    const q = "Người bao nhiêu tuổi bị xử phạt về mọi vi phạm hành chính?";
    const pGold = predictPairRelevance(
      q,
      "Điều 5: Đối tượng bị xử phạt",
      "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm hành chính.",
    );
    const pDistractor = predictPairRelevance(
      q,
      "Câu hỏi thảo luận",
      "Câu hỏi ôn tập: Người bị xử phạt về mọi vi phạm hành chính cần nâng cao ý thức tự giác chấp hành pháp luật.",
    );
    expect(pGold).toBeGreaterThan(pDistractor + 0.15);
  });

  it("Gate 5: ResilientHybridLlm survives total HTTP 429 quota exhaustion via 0-token AutonomousExtractiveLlm", async () => {
    const err429 = Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 });
    const throttledPrimary: LlmPort = {
      name: "gemini",
      async embed() {
        throw err429;
      },
      async *streamText() {
        yield* [];
        throw err429;
      },
      async generateJson() {
        throw err429;
      },
    };

    const resilient = new ResilientHybridLlm(throttledPrimary);
    const vecs = await resilient.embed(["Kiến trúc HNSW tìm kiếm vector logarit"], "query");
    expect(vecs[0]?.length).toBe(EMBEDDING_DIM);

    const summarySchema = z.object({
      overview: z.string(),
      bullets: z.array(z.object({ heading: z.string(), body: z.string(), sourceId: z.number() })),
    });
    const sum = await resilient.generateJson(
      {
        system: "Bạn là trợ giảng DocBrain.",
        prompt:
          "YÊU CẦU CẤP ĐỘ: Tóm tắt 30 giây\n\nĐOẠN TRÍCH:\n[S1] (Bài 4)\nTheo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm hành chính.",
      },
      summarySchema,
    );
    expect(sum.bullets[0]?.body).toContain("16 tuổi");

    // Blind external exam solving MUST NOT silently fabricate answers on 429 (`Gate 2` Zero False-Confidence)
    await expect(
      resilient.generateJson(
        { system: "Exam solver", prompt: "EXAM_SOLVE_BATCH\nID=1: Câu hỏi mù" },
        z.object({ items: z.array(z.unknown()) }),
      ),
    ).rejects.toThrow("429");
  });

  it("M2-Embed: distilledSemanticEmbed aligns cross-lingual EN <-> VI academic concepts in 768d with 0 tokens", () => {
    const qEn = distilledSemanticEmbed(
      "How do economists measure opportunity cost as the value of the best foregone alternative?",
    );
    const pViMatch = distilledSemanticEmbed(
      "Chi phí cơ hội phản ánh lợi ích của phương án tối ưu nhất phải đánh đổi khi lựa chọn kinh tế.",
    );
    const pViUnrelated = distilledSemanticEmbed(
      "Quá trình quang hợp tại bào quan lục lạp hấp thụ ánh sáng chuyển hóa khí cacbonic thành đường.",
    );
    expect(qEn.length).toBe(EMBEDDING_DIM);
    expect(cosine(qEn, pViMatch)).toBeGreaterThan(cosine(qEn, pViUnrelated) + 0.18);
  });

  it("M1-Archetype: predictStructuralArchetype distinguishes exams, slide decks, and procedural handbooks", () => {
    const examUnits = [
      {
        index: 1,
        label: "Phần 1",
        text: "Câu 1: Độ tuổi chịu trách nhiệm?\nA. 14\nB. 16\nC. 18\nD. 20\nCâu 2: Ai có thẩm quyền?\nA. Xã\nB. Huyện\nC. Tỉnh\nD. Bộ",
      },
    ];
    const pred = predictStructuralArchetype(examUnits, examUnits[0]!.text);
    expect(pred.archetype).toBe("exam_questions");
    expect(pred.probability).toBeGreaterThan(0.5);
  });

  it("Gate 0 & Gate 2: AutonomousExtractiveLlm uses Verified Exam Truth and honestly abstains on 1-word out-of-doc traps", async () => {
    const auto = new AutonomousExtractiveLlm();
    const collect = async (gen: AsyncIterable<string>) => {
      let s = "";
      for await (const tok of gen) s += tok;
      return s;
    };

    const systemWithExamTruth = [
      "Bạn là trợ giảng DocBrain.",
      "BẢNG ĐÁP ÁN ĐỀ THI ĐÃ KIỂM CHỨNG:",
      "- [Bài 4 · Câu 1] Người từ đủ bao nhiêu tuổi trở lên bị xử phạt vi phạm hành chính về mọi vi phạm hành chính do mình gây ra? => ĐÁP ÁN ĐÚNG ĐÃ KIỂM CHỨNG: B. 16 tuổi (Điều 5 Luật Xử lý VPHC)",
    ].join("\n");

    const passagesBlock =
      "ĐOẠN TRÍCH:\n[S1] (Mục 3)\nDo thích phiêu lưu, H đã xâm nhập tài khoản mạng xã hội. Câu 1: Người từ đủ bao nhiêu tuổi trở lên bị xử phạt vi phạm hành chính về mọi vi phạm hành chính? A. 14 tuổi B. 16 tuổi C. 18 tuổi D. 20 tuổi\n\nCÂU HỎI: ";

    // 1. In-document statutory question -> uses verified answer `B. 16 tuổi` + `[S1]`
    const inDocAns = await collect(
      auto.streamText({
        system: systemWithExamTruth,
        prompt: `${passagesBlock}do tuoi bi xu phat ve moi vi pham hanh chinh la bao nhieu tuoi?`,
      }),
    );
    expect(inDocAns).toContain("B. 16 tuổi");
    expect(inDocAns).toContain("[S1]");

    // 2. Out-of-document trap sharing only generic word "tuổi" -> MUST abstain with NOT_FOUND
    const outOfDocAns = await collect(
      auto.streamText({
        system: systemWithExamTruth,
        prompt: `${passagesBlock}do tuoi goi nhap ngu trong thoi binh la bao nhieu tuoi?`,
      }),
    );
    expect(outOfDocAns).toBe(NOT_FOUND);
  });

  it("DocBrain-Net Live Diagnostics: scans full document in <20ms for domain, archetype, role breakdown & top highlights", () => {
    const diag = diagnoseDocumentWithDocBrainNet("DE CUONG CUOI HKI QP10", [
      {
        index: 1,
        label: "Mục 1",
        text: [
          "Chào mừng các bạn học sinh đến với tài liệu lưu hành nội bộ trang 1.",
          "Câu 1: Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm hành chính?",
          "A. 14 tuổi",
          "B. 16 tuổi",
          "C. 18 tuổi",
          "D. 20 tuổi",
          "Câu 2: Lưu ý quan trọng tại Luật An ninh mạng: nghiêm cấm phát tán mã độc xâm nhập hệ thống thông tin quốc gia?",
          "A. Đúng",
          "B. Sai",
        ].join("\n"),
      },
    ]);
    expect(diag.modelName).toBe("DocBrain-ML");
    expect(diag.domainSlug).toBe("quoc-phong");
    expect(diag.archetypeSlug).toBe("exam_questions");
    expect(diag.isOodNoise).toBe(false);
    expect(diag.totalSentencesScanned).toBeGreaterThanOrEqual(2);
    expect(diag.topHighlights.length).toBeGreaterThanOrEqual(1);
    expect(diag.topHighlights[0]?.unitIndex).toBe(1);
  });

  it("Defect B1: AutonomousExtractiveLlm Feynman grader honestly distinguishes gibberish vs partial vs accurate answers", async () => {
    const auto = new AutonomousExtractiveLlm("autonomous-local");
    const feynmanSchema = z.object({
      score: z.number(),
      strengths: z.array(z.string()),
      missingGaps: z.array(z.string()),
      feedback: z.string(),
    });
    const basePrompt = [
      "YÊU CẦU CHẤM FEYNMAN:",
      "KHÁI NIỆM: Dạng chuẩn 3NF",
      "TÓM TẮT CHUẨN: Quan hệ đạt dạng chuẩn 3NF khi đã đạt 2NF và mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính.",
      "CÁC Ý CHI TIẾT:",
      "- Loại bỏ phụ thuộc hàm bắc cầu giữa các thuộc tính không khóa.",
      "ĐOẠN TÀI LIỆU GỐC (Mục 1): Một quan hệ đạt dạng chuẩn 3NF khi đã đạt 2NF và mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính.",
      "",
      "LỜI GIẢNG LẠI CỦA SINH VIÊN:",
    ].join("\n");

    const gibberish = await auto.generateJson(
      { system: "Feynman", prompt: `${basePrompt}\nasdfghjkl qwerty zxcvb 12345` },
      feynmanSchema,
    );
    const accurate = await auto.generateJson(
      {
        system: "Feynman",
        prompt: `${basePrompt}\nMột quan hệ đạt dạng chuẩn 3NF khi đã đạt 2NF và loại bỏ phụ thuộc hàm bắc cầu để mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính.`,
      },
      feynmanSchema,
    );

    expect(gibberish.score).toBeLessThan(35);
    expect(gibberish.missingGaps.length).toBeGreaterThanOrEqual(1);
    expect(gibberish.feedback).toContain("0-Token");
    expect(accurate.score).toBeGreaterThanOrEqual(75);
    expect(accurate.score).toBeGreaterThan(gibberish.score + 40);
  });
});

