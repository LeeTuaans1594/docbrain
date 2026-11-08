import { expect, test } from "@playwright/test";
import path from "node:path";
import { TEST_USER } from "./global-setup";

const FIX = path.resolve(__dirname, "../fixtures");
const IMG = path.resolve(__dirname, "../../../docs/images");

test("REAL: chưa đăng nhập bị chuyển về /login; đăng nhập → upload → hỏi đáp Gemini có trích dẫn", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.screenshot({ path: path.join(IMG, "03-landing.png") });

  // protected route redirects
  await page.goto("/app/documents");
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.screenshot({ path: path.join(IMG, "04-login.png") });

  // wrong password
  await page.getByLabel("Email").fill(TEST_USER.email);
  await page.getByLabel("Mật khẩu").fill("sai-mat-khau-123");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("auth-error")).toContainText("không đúng");

  // correct login → back to requested page
  await page.getByLabel("Mật khẩu").fill(TEST_USER.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(/\/app\/documents$/);
  await expect(page.getByTestId("user-email")).toHaveText(TEST_USER.email);

  // upload → real Gemini embeddings → Supabase pgvector
  await page.getByTestId("file-input").setInputFiles(path.join(FIX, "hoc-may-vi.pdf"));
  await expect(page.getByTestId("upload-status")).toContainText("Xong", { timeout: 90_000 });
  await page.getByRole("link", { name: "Bảng điều khiển" }).first().click();
  await expect(page.getByTestId("dashboard-title")).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "05-dashboard.png") });

  await page.getByRole("link", { name: "Thư viện" }).first().click();
  await page.getByRole("link", { name: "Mở tài liệu" }).click();

  // ask → real Gemini answer with a valid citation
  await page.getByRole("textbox", { name: "Câu hỏi" }).fill("MSE dùng để làm gì?");
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  const answer = page.getByTestId("answer").last();
  const cite = answer.getByTestId("citation").first();
  await expect(cite).toBeVisible({ timeout: 60_000 });
  await expect(cite).toHaveText("Trang 2");
  await cite.click();
  await page.screenshot({ path: path.join(IMG, "06-real-qa.png") });
  console.log("ANSWER:", (await answer.innerText()).replace(/\s+/g, " ").slice(0, 300));

  // off-topic question → no hallucination
  await page.getByRole("textbox", { name: "Câu hỏi" }).fill("Ai là tổng thống Mỹ năm 1990?");
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  await expect(page.getByTestId("answer").last()).toContainText("không đề cập", { timeout: 60_000 });

  // sign out
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login/);
});

