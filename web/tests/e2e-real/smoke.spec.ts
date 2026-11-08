import { expect, test } from "@playwright/test";
import path from "node:path";
import { SIGNUP_TEST_USER, TEST_USER } from "./global-setup";

const FIX = path.resolve(__dirname, "../fixtures");
const IMG = path.resolve(__dirname, "../../../docs/images");

test("REAL: đăng ký /signup → đăng nhập admin123@gmail.com (giữ nguyên UUID) → upload → hỏi đáp + tóm tắt + quiz", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.screenshot({ path: path.join(IMG, "03-landing.png") });

  // 1. Protected route redirects unauthenticated user to /login
  await page.goto("/app/documents");
  await expect(page).toHaveURL(/\/login\?next=/);

  // 2. Switch to /signup and verify button cursor: pointer + 2-layer password confirmation + real registration on web
  await page.getByRole("link", { name: "Đăng ký" }).click();
  await expect(page).toHaveURL(/\/signup/);
  await expect(page.getByRole("heading", { name: "Tạo tài khoản" })).toBeVisible();
  const form = page.locator("form:visible");
  const signUpBtn = page.getByRole("button", { name: "Đăng ký" });
  await expect(signUpBtn).toHaveCSS("cursor", "pointer");

  // Mismatched confirm password is rejected first
  await form.getByLabel("Email").fill(SIGNUP_TEST_USER.email);
  await form.getByLabel("Mật khẩu", { exact: true }).fill(SIGNUP_TEST_USER.password);
  await form.getByLabel("Xác nhận mật khẩu").fill("khong-khop-123");
  await signUpBtn.click();
  await expect(form.getByTestId("auth-error")).toContainText("Mật khẩu xác nhận không khớp");

  // Matching confirm password succeeds
  await form.getByLabel("Mật khẩu", { exact: true }).fill(SIGNUP_TEST_USER.password);
  await form.getByLabel("Xác nhận mật khẩu").fill(SIGNUP_TEST_USER.password);
  await signUpBtn.click();

  // Signed up and immediately logged into /app
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByTestId("user-email")).toHaveText(SIGNUP_TEST_USER.email);

  // 3. Sign out → test duplicate signup message on admin123@gmail.com → test /login with admin123@gmail.com
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.getByRole("link", { name: "Đăng ký" }).click();
  await expect(page.getByRole("heading", { name: "Tạo tài khoản" })).toBeVisible();
  await form.getByLabel("Email").fill(TEST_USER.email);
  await form.getByLabel("Mật khẩu", { exact: true }).fill(TEST_USER.password);
  await form.getByLabel("Xác nhận mật khẩu").fill(TEST_USER.password);
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await expect(form.getByTestId("auth-error")).toContainText("đã được đăng ký");

  await page.getByRole("link", { name: "Đăng nhập" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "Đăng nhập" })).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "04-login.png") });

  const loginBtn = page.getByRole("button", { name: "Đăng nhập" });
  await expect(loginBtn).toHaveCSS("cursor", "pointer");
  await form.getByLabel("Email").fill(TEST_USER.email);
  await form.getByLabel("Mật khẩu").fill("sai-mat-khau-123");
  await loginBtn.click();
  await expect(form.getByTestId("auth-error")).toContainText("không đúng");

  // Email stays filled; enter correct password → login succeeds
  await form.getByLabel("Mật khẩu").fill(TEST_USER.password);
  await loginBtn.click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByTestId("user-email")).toHaveText(TEST_USER.email);

  // 4. Go to Library → ensure hoc-may-vi is uploaded & ready in Supabase pgvector
  await page.getByRole("link", { name: "Thư viện" }).first().click();
  await expect(page).toHaveURL(/\/app\/documents$/);
  const openDocLink = page.getByRole("link", { name: "Mở tài liệu" }).first();
  if ((await openDocLink.count()) === 0) {
    await page.getByTestId("file-input").setInputFiles(path.join(FIX, "hoc-may-vi.pdf"));
    await expect(page.getByTestId("upload-status")).toContainText("Xong", { timeout: 90_000 });
  }
  await page.getByRole("link", { name: "Bảng điều khiển" }).first().click();
  await expect(page.getByTestId("dashboard-title")).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "05-dashboard.png") });

  await page.getByRole("link", { name: "Thư viện" }).first().click();
  await page.getByRole("link", { name: "Mở tài liệu" }).first().click();

  // 5. Ask → real Gemini answer with a valid citation
  await page.getByRole("textbox", { name: "Câu hỏi" }).fill("MSE dùng để làm gì?");
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  const answer = page.getByTestId("answer").last();
  const cite = answer.getByTestId("citation").first();
  await expect(cite).toBeVisible({ timeout: 60_000 });
  await expect(cite).toHaveText("Trang 2");
  await expect(cite).toHaveCSS("cursor", "pointer");
  await expect(answer.getByTestId("nli-badge")).toBeVisible({ timeout: 15_000 });
  await cite.click();
  await page.screenshot({ path: path.join(IMG, "06-real-qa.png") });
  console.log("ANSWER:", (await answer.innerText()).replace(/\s+/g, " ").slice(0, 300));

  // 6. Off-topic question → no hallucination
  await page.getByRole("textbox", { name: "Câu hỏi" }).fill("Ai là tổng thống Mỹ năm 1990?");
  await page.getByRole("button", { name: "Gửi câu hỏi" }).click();
  await expect(page.getByTestId("answer").last()).toContainText("không đề cập", { timeout: 60_000 });

  // 7. F04 Summary + F07 NLI badges (real Gemini structured JSON + cache)
  await page.getByTestId("tab-summary").click();
  await expect(page.getByTestId("summary-content")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("summary-bullets").getByTestId("citation").first()).toBeVisible();
  await expect(page.getByTestId("summary-bullets").getByTestId("nli-badge").first()).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "07-real-summary.png") });

  // 8. F06 Quiz + F07 NLI badges (real Gemini 4-option MCQ + grading)
  await page.getByTestId("tab-quiz").click();
  await page.getByTestId("quiz-start").click();
  await expect(page.getByTestId("quiz-item")).toHaveCount(3, { timeout: 60_000 });
  await page.getByTestId("quiz-option-1-0").click();
  await page.getByTestId("quiz-option-2-0").click();
  await page.getByTestId("quiz-option-3-0").click();
  await page.getByTestId("quiz-submit").click();
  await expect(page.getByTestId("quiz-score")).toContainText("/3 câu đúng");
  await expect(page.getByTestId("quiz-explanation-1").getByTestId("nli-badge")).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "08-real-quiz.png") });

  // 9. F08 Flashcards + SM-2 review + CSV export + /app/review page
  await page.getByTestId("tab-flashcards").click();
  await expect(page.getByTestId("flashcard-card")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("flashcard-side")).toContainText("Mặt trước");
  await page.getByTestId("flashcard-card").click();
  await expect(page.getByTestId("flashcard-side")).toContainText("Mặt sau");
  await page.screenshot({ path: path.join(IMG, "09-real-flashcards.png") });

  const downloadPromise = page.waitForEvent("download");
  await page.getByTestId("flashcard-export-csv").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.csv$/);

  await page.getByTestId("flashcard-rate-4").click();
  await expect(page.getByTestId("flashcard-counter")).toContainText("Thẻ 2 /");

  // 10. F09 Bilingual Glossary (real Gemini structured JSON + instant search)
  await page.getByTestId("tab-glossary").click();
  await expect(page.getByTestId("glossary-list")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("glossary-item").first()).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "10-real-glossary.png") });

  // 11. F10 Interactive Mind Map (real Gemini hierarchical branches + node click)
  await page.getByTestId("tab-mindmap").click();
  await expect(page.getByTestId("mindmap-tree")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("mindmap-node").first()).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "11-real-mindmap.png") });

  // 12. F08 Review page (/app/review) + F16 Settings page (/app/settings) + F15 Dark mode & Mobile
  await page.getByRole("link", { name: "Ôn tập" }).first().click();
  await expect(page).toHaveURL(/\/app\/review$/);
  await expect(page.getByTestId("review-page")).toBeVisible();

  await page.getByRole("link", { name: "Cài đặt" }).first().click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByTestId("settings-email")).toHaveText(TEST_USER.email);
  await page.getByTestId("theme-toggle").click();
  await page.screenshot({ path: path.join(IMG, "12-real-settings-dark.png") });
  await page.getByTestId("theme-toggle").click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await expect(page.getByTestId("dashboard-title")).toBeVisible();
  await page.screenshot({ path: path.join(IMG, "13-mobile-dashboard.png") });
  // Account admin123@gmail.com + uploaded document + cached summary/quiz/flashcards/glossary/mindmap remain in Supabase for user testing.
});

