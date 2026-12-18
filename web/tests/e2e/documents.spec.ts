import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const FIX = path.resolve(__dirname, "../fixtures");
const DIACRITICS = "ắ ằ ẳ ẵ ặ ố ồ ổ ỗ ộ ư ứ ừ ử ữ ự đ Đ";

test.describe("F00 — khung ứng dụng", () => {
  test("trang chủ hiển thị và health OK", async ({ page, request }) => {
    const health = await request.get("/api/health");
    expect(health.ok()).toBeTruthy();
    expect((await health.json()).mode).toBe("mock");

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Biến mọi giáo trình thành/ })).toBeVisible();
    await page.goto("/app/documents");
    await expect(page.getByRole("heading", { name: "Thư viện tài liệu" })).toBeVisible();
    await expect(page.getByText("Chế độ thử (mock)")).toBeVisible();
    await expect(page.getByTestId("dropzone")).toBeVisible();
  });

  test("trang không tồn tại → 404 tiếng Việt", async ({ page }) => {
    await page.goto("/app/documents/khong-ton-tai");
    await expect(page.getByRole("heading", { name: "Không tìm thấy trang" })).toBeVisible();
  });
});

test.describe("F01 + F03 — upload, đọc, xem tài liệu", () => {
  test("upload PDF tiếng Việt → đúng 3 trang, đúng dấu, chuyển trang & highlight", async ({ page }) => {
    await page.goto("/app/documents");
    await page.getByTestId("file-input").setInputFiles(path.join(FIX, "hoc-may-vi.pdf"));
    await expect(page.getByTestId("upload-status")).toContainText("Xong", { timeout: 30_000 });
    await expect(page.getByTestId("upload-status")).toContainText("3 trang");

    // library shows the document as ready
    const item = page.getByTestId("library-list").getByRole("listitem").filter({ hasText: "hoc-may-vi" }).first();
    await expect(item).toBeVisible();
    await expect(item.locator("[data-status]")).toHaveAttribute("data-status", "ready");

    await page.getByRole("link", { name: "Mở tài liệu" }).click();
    await expect(page.getByTestId("doc-title")).toHaveText("hoc-may-vi");
    await page.getByTestId("toc-toggle-btn").click();
    await expect(page.getByTestId("unit-list").getByRole("button")).toHaveCount(3);
    await page.getByTestId("toc-toggle-btn").click();
    await expect(page.getByTestId("unit-text")).toContainText("học từ dữ liệu");

    await page.getByRole("button", { name: "Trang sau" }).click();
    await expect(page.getByTestId("unit-label")).toHaveText("Trang 2");
    await expect(page.getByTestId("unit-text")).toContainText(DIACRITICS);

    // citation deep-link highlights the quote
    const url = new URL(page.url());
    await page.goto(`${url.pathname}?u=2&q=${encodeURIComponent("Sai số bình phương trung bình")}`);
    await expect(page.getByTestId("highlight")).toHaveText("Sai số bình phương trung bình");

    // invalid unit number falls back to the first unit
    await page.goto(`${url.pathname}?u=999`);
    await expect(page.getByTestId("unit-label")).toHaveText("Trang 1");
  });

  test("upload DOCX → chia theo mục, giữ bảng", async ({ page }) => {
    await page.goto("/app/documents");
    await page.getByTestId("file-input").setInputFiles(path.join(FIX, "hoc-may-vi.docx"));
    await expect(page.getByTestId("upload-status")).toContainText("2 mục", { timeout: 30_000 });
    await page.getByRole("link", { name: "Mở tài liệu" }).click();
    await expect(page.getByTestId("unit-label")).toContainText("Mục 1: Chương 1");
    await page.getByTestId("toc-toggle-btn").click();
    await page.getByTestId("unit-list").getByRole("button", { name: /Mục 2/ }).click();
    await expect(page.getByTestId("unit-text")).toContainText("MSE");
    await expect(page.getByTestId("unit-text")).toContainText("Sai số bình phương trung bình");
  });

  test("PDF scan (không có chữ) → cảnh báo", async ({ page }) => {
    await page.goto("/app/documents");
    await page.getByTestId("file-input").setInputFiles(path.join(FIX, "scanned-like.pdf"));
    await expect(page.getByRole("alert").filter({ hasText: "Không tìm thấy chữ" })).toBeVisible({ timeout: 30_000 });
  });

  test("định dạng không hỗ trợ → từ chối", async ({ page }) => {
    await page.goto("/app/documents");
    await page.getByTestId("file-input").setInputFiles({
      name: "tep-nen.zip",
      mimeType: "application/zip",
      buffer: Buffer.from("PK\x03\x04"),
    });
    await expect(page.getByRole("alert").filter({ hasText: "Chỉ hỗ trợ file PDF" })).toBeVisible();
  });

  test("xóa tài liệu khỏi thư viện", async ({ page }) => {
    const title = `xoa-thu-${Date.now()}`;
    await page.goto("/app/documents");
    await page.getByTestId("file-input").setInputFiles({
      name: `${title}.docx`,
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: fs.readFileSync(path.join(FIX, "hoc-may-vi.docx")),
    });
    await expect(page.getByTestId("upload-status")).toContainText("Xong", { timeout: 30_000 });
    const del = page.getByRole("button", { name: `Xóa ${title}` });
    await expect(del).toBeVisible();
    await del.click();
    await page.getByTestId("delete-doc-confirm").click();
    await expect(del).toHaveCount(0);
  });
});

