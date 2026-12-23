import { describe, expect, it } from "vitest";
import { selectStratifiedUnitIndices } from "@/features/analyzer/docbrain-net";
import { shouldIgnoreStudyShortcut } from "@/features/study/workspace-state";
import { escapeHtml, markdownToPrintableHtml } from "@/features/study/study-guide-toolbar";
import { sm2Review, type FlashcardItem } from "@/features/flashcards/schema";

describe("Wave 8 Reliability, Sampling, IME Shortcuts, Export XSS & SM-2 Boundary", () => {
  it("selectStratifiedUnitIndices always covers first (0) and final tail page across long docs", () => {
    const short = selectStratifiedUnitIndices(10, 24);
    expect(short).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    const long35 = selectStratifiedUnitIndices(35, 24);
    expect(long35).toHaveLength(24);
    expect(long35[0]).toBe(0);
    expect(long35[long35.length - 1]).toBe(34);
    expect(new Set(long35).size).toBe(24);
  });

  it("shouldIgnoreStudyShortcut guards Vietnamese IME, key repeat, modifiers, inputs, and focused controls", () => {
    expect(shouldIgnoreStudyShortcut({ isComposing: true })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ repeat: true })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ ctrlKey: true })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ metaKey: true })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ altKey: true })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ targetTag: "input" })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ targetTag: "TEXTAREA" })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ targetTag: "SELECT" })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ isContentEditable: true })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ isNonCardInteractive: true })).toBe(true);
    expect(shouldIgnoreStudyShortcut({ targetTag: "BODY" })).toBe(false);
    expect(shouldIgnoreStudyShortcut({ targetTag: "BUTTON", isNonCardInteractive: false })).toBe(false);
  });

  it("escapeHtml and markdownToPrintableHtml neutralize hostile markup while preserving Vietnamese & citations", () => {
    expect(escapeHtml(`<script>alert('xss')</script>`)).toBe(
      "&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;",
    );
    const html = markdownToPrintableHtml(
      `# Đề cương Tiếng Việt\n- **Trọng tâm**: <img src=x onerror="alert(1)"> [Trang 2]`,
      `Đề cương "Thử" <script>`,
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img ");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(html).toContain("Đề cương Tiếng Việt");
    expect(html).toContain("[Trang 2]");
  });

  it("sm2Review handles Asia/Ho_Chi_Minh midnight boundary deterministically (read-only math check)", () => {
    // 23:55 ICT on 2026-12-23 == 16:55:00Z
    const nearMidnightIct = new Date("2026-12-23T16:55:00.000Z");
    const base: FlashcardItem = {
      id: 1,
      front: "Câu hỏi mẫu",
      back: "Đáp án mẫu",
      source: { sid: 1, unitStart: 1, unitEnd: 1, label: "Trang 1", snippet: "mẫu" },
      reps: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueAt: nearMidnightIct.toISOString(),
    };

    const good = sm2Review(base, 4, nearMidnightIct);
    expect(good.reps).toBe(1);
    expect(good.intervalDays).toBe(1);
    expect(new Date(good.dueAt).getTime() - nearMidnightIct.getTime()).toBe(86_400_000);

    const forgot = sm2Review(good, 1, nearMidnightIct);
    expect(forgot.reps).toBe(0);
    expect(forgot.intervalDays).toBe(0);
    expect(forgot.dueAt).toBe(nearMidnightIct.toISOString());
  });
});

