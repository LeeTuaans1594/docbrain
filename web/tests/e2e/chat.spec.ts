import { expect, test } from "@playwright/test";
import path from "node:path";

const FIX = path.resolve(__dirname, "../fixtures");

test.describe("F05 — hỏi đáp có trích dẫn (mock LLM)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/app/documents");
    await page.getByTestId("file-input").setInputFiles(path.join(FIX, "hoc-may-vi.pdf"));
    await expect(page.getByTestId("upload-status")).toContainText("Xong", { timeout: 30_000 });
    await page.getByRole("link", { name: "Mở tài liệu" }).click();
    await expect(page.getByTestId("chat-panel")).toBeVisible();
  });

  test("trả lời kèm trích dẫn, bấm trích dẫn → mở đúng trang và tô vàng, chat vẫn giữ", async ({ page }) => {
    await page.getByRole("textbox", { name: "Câu hỏi" }).fill("hoi quy tuyen tinh danh gia mo hinh bang gi?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();

    const answer = page.getByTestId("answer").last();
    await expect(answer).toContainText("Hồi quy tuyến tính");
    const cite = answer.getByTestId("citation").first();
    await expect(cite).toHaveText("Trang 2");

    await cite.click();
    await expect(page.getByTestId("unit-label")).toHaveText("Trang 2");
    await expect(page.getByTestId("highlight").first()).toBeVisible();
    // chat history survives the navigation
    await expect(page.getByTestId("question")).toHaveCount(1);
    await expect(page.getByTestId("answer")).toHaveCount(1);
  });

  test("câu hỏi ngoài tài liệu → nói rõ không đề cập, không bịa", async ({ page }) => {
    await page.getByRole("textbox", { name: "Câu hỏi" }).fill("Thủ đô của nước Pháp là gì?");
    await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
    await expect(page.getByTestId("answer").last()).toContainText("Tài liệu không đề cập");
    await expect(page.getByTestId("answer").last().getByTestId("citation")).toHaveCount(0);
  });

  test("API: câu hỏi rỗng → 400", async ({ page, request }) => {
    const id = new URL(page.url()).pathname.split("/").pop();
    const res = await request.post(`/api/documents/${id}/ask`, { data: { question: "" } });
    expect(res.status()).toBe(400);
  });
});

