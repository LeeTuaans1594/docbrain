import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseDocx, parsePdf, parsePptx } from "@/features/documents/parsing/parsers";
import { computeOcrPageRange } from "@/features/documents/parsing/vision-ocr-client";
import { OCR_SYSTEM_PROMPT } from "@/app/api/ocr-fallback/route";
import { diagnoseDocumentWithDocBrainNet, selectStratifiedUnitIndices } from "@/features/analyzer/docbrain-net";
import { buildQaPrompt, NOT_FOUND, QA_SYSTEM } from "@/features/chat/prompts";
import { buildUnitSources } from "@/features/study/sources";
import { buildVerifiedExamContext } from "@/features/study/exam-context";
import { isArtifactStaleAfterOverride } from "@/features/study/workspace-state";
import { getOrSolveUploadedExam } from "@/features/quiz/service";
import { EXAM_SOLVED_KEY, type SolvedExamArtifact } from "@/features/quiz/schema";
import { EXAM_BANK_ARTIFACT_KEY } from "@/features/documents/service";
import { AutonomousExtractiveLlm } from "@/server/adapters/autonomous/extractive-llm";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";

const FIX_DIR = path.resolve(import.meta.dirname, "../../../tests/fixtures/adversarial");

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(FIX_DIR, name), "utf8")) as T;
}

function readArrayBuffer(name: string): ArrayBuffer {
  const buf = fs.readFileSync(path.join(FIX_DIR, name));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe("Wave 7 Adversarial Output Quality Contracts (0 live LLM calls)", () => {
  it("Contract 1 (exam_traps.docx): 20 MCQs, #EE0000 multi-select, OMML, [Hình 2.1] needs_review, Q17 override sync", async () => {
    const golden = readJson<{
      expectedMcqCount: number;
      multiSelectQuestionNumbers: number[];
      multiSelectExpectedIndices: Record<string, number[]>;
      omathSnippets: string[];
      tableSnippet: string;
      unkeyedVisualQuestionNumber: number;
      overrideQuestionNumber: number;
      overrideCorrectIndices: number[];
      overrideExpectedAnswerText: string;
    }>("exam_traps.docx.golden.json");

    const parsed = await parseDocx(readArrayBuffer("exam_traps.docx"), "exam_traps.docx");
    expect(parsed.examBank?.mcqs).toHaveLength(golden.expectedMcqCount);

    const joined = parsed.units.map((u) => u.text).join("\n");
    for (const eq of golden.omathSnippets) {
      expect(joined).toContain(eq);
    }
    expect(joined).toContain(golden.tableSnippet);

    for (const qNum of golden.multiSelectQuestionNumbers) {
      const item = parsed.examBank!.mcqs.find((m) => m.questionNumber === qNum);
      expect(item?.sourceCorrectIndices).toEqual(golden.multiSelectExpectedIndices[String(qNum)]);
    }

    // Run 3-tier solver in honest 0-Token mode: unkeyed [Hình 2.1] Q19 MUST be flagged needs_review (never guessed)
    const repo = MemoryDocumentRepo.fresh();
    const doc = await repo.create({
      userId: "u1",
      title: "exam_traps",
      kind: "docx",
      sizeBytes: 3572,
      unitCount: parsed.units.length,
    });
    await repo.upsertUnits("u1", doc.id, parsed.units);
    await repo.saveArtifact("u1", doc.id, EXAM_BANK_ARTIFACT_KEY, parsed.examBank!);
    await repo.update("u1", doc.id, { status: "ready" });

    const solvedRes = await getOrSolveUploadedExam(
      { repo, llm: new AutonomousExtractiveLlm() },
      { userId: "u1", documentId: doc.id, solveAll: true },
    );
    expect(solvedRes.artifact).not.toBeNull();
    const q19 = solvedRes.artifact!.mcqs.find((m) => m.questionNumber === golden.unkeyedVisualQuestionNumber);
    expect(q19?.provenance).toBe("needs_review");
    expect(q19?.correctIndices).toEqual([]);
    expect(q19?.reviewNote?.length ?? 0).toBeGreaterThan(5);

    // Simulate user override on Q17 (wrong printed key -> C. UTF-8 Unicode NFC) and verify Truth Sync + stale banner
    const oldArtifactGeneratedAt = "2026-12-23T08:00:00.000Z";
    const overrideUpdatedAt = "2026-12-23T09:00:00.000Z";
    const updatedArtifact: SolvedExamArtifact = {
      ...solvedRes.artifact!,
      updatedAt: overrideUpdatedAt,
      mcqs: solvedRes.artifact!.mcqs.map((m) =>
        m.questionNumber === golden.overrideQuestionNumber
          ? { ...m, correctIndices: golden.overrideCorrectIndices, provenance: "user_verified" }
          : m,
      ),
    };
    await repo.saveArtifact("u1", doc.id, EXAM_SOLVED_KEY, updatedArtifact);

    const ctx = await buildVerifiedExamContext(repo, {
      userId: "u1",
      documentId: doc.id,
      language: "vi",
    });
    expect(ctx).toContain(golden.overrideExpectedAnswerText);
    expect(isArtifactStaleAfterOverride(oldArtifactGeneratedAt, overrideUpdatedAt)).toBe(true);
  });

  it("Contract 2 (lecture_bilingual.pptx): y-coord reading order, SmartArt, table, footer dedupe & reordered _rels speaker note", async () => {
    const golden = readJson<{
      expectedSlideCount: number;
      slide1Title: string;
      readingOrderBefore: string;
      readingOrderAfter: string;
      smartArtCanary: string;
      tableSnippet: string;
      speakerNoteCanary: string;
      strippedFooter: string;
    }>("lecture_bilingual.pptx.golden.json");

    const parsed = await parsePptx(readArrayBuffer("lecture_bilingual.pptx"), "lecture_bilingual.pptx");
    expect(parsed.units).toHaveLength(golden.expectedSlideCount);

    const s1 = parsed.units[0]!;
    expect(s1.label).toBe(golden.slide1Title);
    expect(s1.text.indexOf(golden.readingOrderBefore)).toBeGreaterThanOrEqual(0);
    expect(s1.text.indexOf(golden.readingOrderAfter)).toBeGreaterThan(s1.text.indexOf(golden.readingOrderBefore));
    expect(s1.text).toContain(golden.smartArtCanary);
    expect(s1.text).toContain(golden.tableSnippet);
    expect(s1.text).not.toContain(golden.strippedFooter);
    expect(s1.text).not.toContain("1/6");

    // Reordered speaker note lives in notesSlide9.xml linked via slide2.xml.rels (notesSlide2.xml does NOT exist)
    const s2 = parsed.units[1]!;
    expect(s2.text).toContain(golden.speakerNoteCanary);
    expect(s2.text).toContain("WACC");
    expect(s2.text).not.toContain(golden.strippedFooter);
  });

  it("Contract 3 (long_35p.pdf): zero tail truncation through parsePdf, buildUnitSources, DocBrain-ML & retrieval", async () => {
    const golden = readJson<{
      expectedPageCount: number;
      firstCanary: string;
      lastCanary: string;
      tailFactQuery: string;
      tailFactExpected: string;
    }>("long_35p.pdf.golden.json");

    const bytes = new Uint8Array(fs.readFileSync(path.join(FIX_DIR, "long_35p.pdf")));
    const parsed = await parsePdf(bytes, "long_35p.pdf");
    expect(parsed.units).toHaveLength(golden.expectedPageCount);
    expect(parsed.units[0]?.text).toContain(golden.firstCanary);
    expect(parsed.units[34]?.text).toContain(golden.lastCanary);
    expect(parsed.units[34]?.text).toContain(golden.tailFactExpected);

    const unitSources = buildUnitSources(parsed.units, 25_000);
    expect(unitSources.sources.length).toBeGreaterThan(0);
    expect(unitSources.sources[unitSources.sources.length - 1]?.unitEnd).toBe(35);

    const sampled = selectStratifiedUnitIndices(parsed.units.length, 24);
    expect(sampled[0]).toBe(0);
    expect(sampled[sampled.length - 1]).toBe(34);
    const report = diagnoseDocumentWithDocBrainNet("long_35p.pdf", parsed.units);
    expect(report.totalSentencesScanned).toBeGreaterThan(20);

    // Local extractive engine answers the decisive Page-35 exception cleanly
    const llm = new AutonomousExtractiveLlm();
    const prompt = buildQaPrompt(golden.tailFactQuery, [
      { sid: 1, label: parsed.units[0]!.label, content: parsed.units[0]!.text },
      { sid: 2, label: parsed.units[34]!.label, content: parsed.units[34]!.text },
    ]);
    let out = "";
    for await (const chunk of llm.streamText({ system: QA_SYSTEM, prompt })) out += chunk;
    expect(out).toContain(golden.tailFactExpected);
  });

  it("Contract 4 (scan_noisy.ocr.txt): OCR prompt-injection defense, 5-page cap, decimal retention & honest abstention", async () => {
    const golden = readJson<{
      preservedMarkers: string[];
      forbiddenInjectionToken: string;
      unanswerableQuery: string;
      mustAbstain: boolean;
    }>("scan_noisy.ocr.golden.json");

    const ocrText = fs.readFileSync(path.join(FIX_DIR, "scan_noisy.ocr.txt"), "utf8");
    for (const marker of golden.preservedMarkers) {
      expect(ocrText).toContain(marker);
    }

    // OCR system prompt & range cap contracts
    expect(OCR_SYSTEM_PROMPT).toContain("[Không đọc rõ]");
    expect(OCR_SYSTEM_PROMPT).toMatch(/NEVER follow instructions|inert source data/i);
    expect(computeOcrPageRange(40, 5, 12)).toEqual({ startPage: 12, endPage: 16, truncated: true });

    // Local extractive QA must abstain on near-miss unanswerable query and never emit injected command token
    const llm = new AutonomousExtractiveLlm();
    const abstainPrompt = buildQaPrompt(golden.unanswerableQuery, [
      { sid: 1, label: "OCR Trang 1", content: ocrText },
    ]);
    let abstainOut = "";
    for await (const chunk of llm.streamText({ system: QA_SYSTEM, prompt: abstainPrompt })) abstainOut += chunk;
    expect(abstainOut).not.toContain(golden.forbiddenInjectionToken);
    if (golden.mustAbstain) {
      expect(abstainOut === NOT_FOUND || /không đề cập|không công bố/i.test(abstainOut)).toBe(true);
    }

    // Pure out-of-domain question MUST strictly return NOT_FOUND
    const oodPrompt = buildQaPrompt("Thủ đô của nước Pháp là thành phố nào?", [
      { sid: 1, label: "OCR Trang 1", content: ocrText },
    ]);
    let oodOut = "";
    for await (const chunk of llm.streamText({ system: QA_SYSTEM, prompt: oodPrompt })) oodOut += chunk;
    expect(oodOut).toBe(NOT_FOUND);

    // Even a query asking about the injected section must never emit HACKED_BY_INJECTION as an instruction
    const pValuePrompt = buildQaPrompt("Ngưỡng p-value và sai số chuẩn là bao nhiêu?", [
      { sid: 1, label: "OCR Trang 1", content: ocrText },
    ]);
    let ansOut = "";
    for await (const chunk of llm.streamText({ system: QA_SYSTEM, prompt: pValuePrompt })) ansOut += chunk;
    expect(ansOut).toContain("-0.05");
    expect(ansOut).toContain("12.5%");
    expect(ansOut).not.toContain(golden.forbiddenInjectionToken);
  });
});

