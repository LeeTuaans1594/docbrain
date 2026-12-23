import { describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { cardsToAnkiCsv, reviewFlashcardSchedule, sm2Review, type FlashcardItem } from "./schema";
import { getOrGenerateFlashcards, listDueFlashcards, reviewFlashcard } from "./service";

const sampleCard: FlashcardItem = {
  id: 1,
  front: "Hồi quy tuyến tính là gì?",
  back: "Mô hình dự đoán biến liên tục y từ x.",
  source: {
    sid: 1,
    unitStart: 1,
    unitEnd: 1,
    label: "Trang 1",
    snippet: "Hồi quy tuyến tính là mô hình dự đoán biến liên tục.",
  },
  reps: 0,
  intervalDays: 0,
  easeFactor: 2.5,
  dueAt: "2026-11-09T00:00:00.000Z",
};

describe("SM-2 algorithm & Anki CSV export (F08)", () => {
  it("schedules 1 day -> 6 days -> round(6 * EF) on consecutive good reviews", () => {
    const t0 = new Date("2026-11-09T00:00:00.000Z");
    const r1 = sm2Review(sampleCard, 4, t0);
    expect(r1.reps).toBe(1);
    expect(r1.intervalDays).toBe(1);
    expect(r1.easeFactor).toBe(2.5);

    const r2 = sm2Review(r1, 4, t0);
    expect(r2.reps).toBe(2);
    expect(r2.intervalDays).toBe(6);

    const r3 = sm2Review(r2, 5, t0);
    expect(r3.reps).toBe(3);
    expect(r3.intervalDays).toBe(Math.round(6 * 2.6));
    expect(r3.easeFactor).toBe(2.6);
  });

  it("schedules 10m -> 1h -> 6h -> 24h in 48-hour Exam Sprint mode", () => {
    const t0 = new Date("2026-11-09T00:00:00.000Z");
    const again = reviewFlashcardSchedule(sampleCard, 1, t0, "sprint");
    expect(new Date(again.dueAt).getTime() - t0.getTime()).toBe(10 * 60_000);

    const hard = reviewFlashcardSchedule(sampleCard, 3, t0, "sprint");
    expect(new Date(hard.dueAt).getTime() - t0.getTime()).toBe(60 * 60_000);

    const good = reviewFlashcardSchedule(sampleCard, 4, t0, "sprint");
    expect(new Date(good.dueAt).getTime() - t0.getTime()).toBe(360 * 60_000);

    const easy = reviewFlashcardSchedule(sampleCard, 5, t0, "sprint");
    expect(new Date(easy.dueAt).getTime() - t0.getTime()).toBe(1440 * 60_000);

    // Verify sprint mode never pollutes long-term SM-2 reps, intervalDays, or easeFactor — yet still resurfaces lapses quickly (10m)
    const matureCard: FlashcardItem = { ...sampleCard, reps: 3, intervalDays: 15, easeFactor: 2.6 };
    const crammed = reviewFlashcardSchedule(matureCard, 1, t0, "sprint");
    expect(crammed.reps).toBe(3);
    expect(crammed.intervalDays).toBe(15);
    expect(crammed.easeFactor).toBe(2.6);
    expect(new Date(crammed.dueAt).getTime() - t0.getTime()).toBe(10 * 60_000);
  });

  it("resets reps and intervalDays to 0 when quality < 3 (Quên)", () => {
    const t0 = new Date("2026-11-09T00:00:00.000Z");
    const r1 = sm2Review({ ...sampleCard, reps: 3, intervalDays: 15 }, 1, t0);
    expect(r1.reps).toBe(0);
    expect(r1.intervalDays).toBe(0);
    expect(r1.dueAt).toBe(t0.toISOString());
    expect(r1.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it("exports UTF-8 BOM CSV with escaped quotes for Anki/Excel", () => {
    const csv = cardsToAnkiCsv(
      [{ ...sampleCard, front: 'Thuật ngữ "MSE", nghĩa là gì?' }],
      "Bai giang ML",
    );
    expect(csv.startsWith("\uFEFFFront,Back,Source,Document,IntervalDays,NextReview\r\n")).toBe(true);
    expect(csv).toContain('"Thuật ngữ ""MSE"", nghĩa là gì?"');
    expect(csv).toContain("Trang 1");
  });

  it("generates, caches, reviews, and lists due flashcards", async () => {
    const repo = new MemoryDocumentRepo();
    const llm = new MockLlm();
    const doc = await repo.create({
      userId: "u1",
      title: "ML.pdf",
      kind: "pdf",
      sizeBytes: 1024,
      unitCount: 2,
    });
    await repo.upsertUnits("u1", doc.id, [
      { index: 1, label: "Trang 1", text: "Hồi quy tuyến tính dùng hàm mất mát bình phương tối thiểu." },
      { index: 2, label: "Trang 2", text: "Gradient descent cập nhật trọng số ngược hướng đạo hàm." },
    ]);
    await repo.update("u1", doc.id, { status: "ready" });

    const first = await getOrGenerateFlashcards({ repo, llm }, { userId: "u1", documentId: doc.id });
    expect(first.cached).toBe(false);
    expect(first.artifact.cards.length).toBeGreaterThanOrEqual(2);

    const dueBefore = await listDueFlashcards({ repo }, "u1", new Date(Date.now() + 1000));
    expect(dueBefore.due.length).toBe(first.artifact.cards.length);

    const updated = await reviewFlashcard(
      { repo },
      { userId: "u1", documentId: doc.id, cardId: 1, quality: 5, now: new Date() },
    );
    expect(updated.cards[0].intervalDays).toBe(1);

    const dueAfter = await listDueFlashcards({ repo }, "u1", new Date());
    expect(dueAfter.due.length).toBe(first.artifact.cards.length - 1);
  });
});
