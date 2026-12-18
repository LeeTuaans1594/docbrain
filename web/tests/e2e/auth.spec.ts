import { expect, test } from "@playwright/test";

test.describe("F11 + F14 — đăng nhập & khung ứng dụng (mock)", () => {
  test("trang giới thiệu → đăng nhập demo → bảng điều khiển → thư viện", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Đăng nhập" }).first().click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
    await expect(page.getByText("Đang ở chế độ thử (mock)")).toBeVisible();

    await page.getByLabel("Email").fill("sinhvien@example.com");
    await page.getByLabel("Mật khẩu").fill("matkhau123");
    await page.getByRole("button", { name: "Đăng nhập" }).click();

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByTestId("dashboard-title")).toContainText(/chào/i);
    await expect(page.getByRole("navigation", { name: "Điều hướng chính" }).first()).toBeVisible();

    await page.getByRole("link", { name: "Thư viện" }).first().click();
    await expect(page.getByRole("heading", { name: "Thư viện tài liệu" })).toBeVisible();
  });

  test("validate form: mật khẩu ngắn và mật khẩu xác nhận không khớp bị chặn ở server", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Email").fill("a@b.co");
    // bypass the browser minLength to exercise server-side validation
    await page.getByLabel("Mật khẩu", { exact: true }).evaluate((el) => el.removeAttribute("minlength"));
    await page.getByLabel("Xác nhận mật khẩu").evaluate((el) => el.removeAttribute("minlength"));
    await page.getByLabel("Mật khẩu", { exact: true }).fill("123");
    await page.getByLabel("Xác nhận mật khẩu").fill("123");
    await page.getByRole("button", { name: "Đăng ký" }).click();
    await expect(page.getByTestId("auth-error")).toContainText("tối thiểu 8 ký tự");

    await page.getByLabel("Mật khẩu", { exact: true }).fill("12345678");
    await page.getByLabel("Xác nhận mật khẩu").fill("87654321");
    await page.getByRole("button", { name: "Đăng ký" }).click();
    await expect(page.getByTestId("auth-error")).toContainText("Mật khẩu xác nhận không khớp");
  });
});

