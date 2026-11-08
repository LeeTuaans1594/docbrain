import { expect, test } from "@playwright/test";
import path from "node:path";

const FIX = path.resolve(__dirname, "../fixtures");

test.describe("F04 + F06 — tóm tắt 3 cấp độ & quiz trắc nghiệm (mock LLM)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/app/documents");
    await page.getByTestId("file-input").setInputFiles(path.join(FIX, "hoc-may-vi.pdf"));
    await expect(page.getByTestId("upload-status")).toContainText("Xong", { timeout: 30_000 });
    await page.getByRole("link", { name: "Mở tài liệu" }).click();
    await expect(page.getByTestId("study-panel")).toBeVisible();
  });

  test("F04: tóm tắt 3 cấp độ + cache + tạo lại + bấm trích dẫn mở đúng trang", async ({ page }) => {
    await page.getByTestId("tab-summary").click();
    await expect(page.getByTestId("summary-content")).toBeVisible();
    await expect(page.getByTestId("summary-cache-badge")).toHaveText("Vừa tạo mới");

    // Click citation on 2nd bullet → jumps to Trang 2 and highlights
    const secondCite = page.getByTestId("summary-bullets").getByTestId("citation").nth(1);
    await expect(secondCite).toHaveText("Trang 2");
    await secondCite.click();
    await expect(page.getByTestId("unit-label")).toHaveText("Trang 2");
    await expect(page.getByTestId("highlight").first()).toBeVisible();

    // Switch to section level then back to brief → brief is served from cache
    await page.getByTestId("summary-level-section").click();
    await expect(page.getByTestId("summary-cache-badge")).toHaveText("Vừa tạo mới");
    await page.getByTestId("summary-level-brief").click();
    await expect(page.getByTestId("summary-cache-badge")).toHaveText("Đã lưu cache");

    // Click Regenerate → freshly generated
    await page.getByTestId("summary-regenerate").click();
    await expect(page.getByTestId("summary-cache-badge")).toHaveText("Vừa tạo mới");
  });

  test("F06: tạo quiz 3 câu → làm bài → chấm điểm → lọc câu sai → bấm trích dẫn", async ({ page }) => {
    await page.getByTestId("tab-quiz").click();
    await expect(page.getByTestId("quiz-panel")).toBeVisible();

    await page.getByTestId("quiz-start").click();
    await expect(page.getByTestId("quiz-item")).toHaveCount(3);

    // Pick right answer (0) for Q1 & Q3, wrong answer (1) for Q2
    await page.getByTestId("quiz-option-1-0").click();
    await page.getByTestId("quiz-option-2-1").click();
    await page.getByTestId("quiz-option-3-0").click();

    await page.getByTestId("quiz-submit").click();
    await expect(page.getByTestId("quiz-score")).toContainText("2/3 câu đúng");

    // Filter only wrong questions
    await page.getByTestId("quiz-filter-wrong").click();
    await expect(page.getByTestId("quiz-item")).toHaveCount(1);

    // Click citation inside explanation → jumps to Trang 2
    const cite = page.getByTestId("quiz-explanation-2").getByTestId("citation");
    await expect(cite).toHaveText("Trang 2");
    await cite.click();
    await expect(page.getByTestId("unit-label")).toHaveText("Trang 2");
  });
});

