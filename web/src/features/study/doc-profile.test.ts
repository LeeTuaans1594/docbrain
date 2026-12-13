import { describe, expect, it } from "vitest";
import { analyzeDocumentProfile } from "./doc-profile";

describe("analyzeDocumentProfile — language & content-type detection", () => {
  it("detects English TOEIC exam as language=en and contentKind=exam_or_practice", () => {
    const profile = analyzeDocumentProfile("ETS TOEIC Practice Test 2026", [
      {
        index: 1,
        label: "Page 1",
        text: "PART 5: Incomplete Sentences. Directions: A word or phrase is missing in each of the sentences below. Choose the best answer.\n101. The marketing director _____ the quarterly budget before the board meeting.\n(A) review (B) reviewed (C) reviewing (D) reviewer",
      },
    ]);
    expect(profile.language).toBe("en");
    expect(profile.contentKind).toBe("exam_or_practice");
  });

  it("detects Vietnamese legal contract as language=vi and contentKind=legal_or_contract", () => {
    const profile = analyzeDocumentProfile("Mẫu_hợp_đồng", [
      {
        index: 1,
        label: "Trang 1",
        text: "HỢP ĐỒNG THUÊ PHÒNG TRỌ. Bên A (Bên cho thuê) và Bên B (Bên thuê) thỏa thuận các điều khoản về quyền lợi, nghĩa vụ, tiền đặt cọc và điều kiện chấm dứt hợp đồng.",
      },
    ]);
    expect(profile.language).toBe("vi");
    expect(profile.contentKind).toBe("legal_or_contract");
  });

  it("detects English technical TypeScript guide as language=en and contentKind=code_or_technical", () => {
    const profile = analyzeDocumentProfile("TypeScript Async Guide", [
      {
        index: 1,
        label: "Section 1",
        text: "export async function fetchUser(id: string): Promise<User> { const res = await fetch(url); if (!res.ok) throw new Error(); return res.json(); } The function uses async/await and interface definitions.",
      },
    ]);
    expect(profile.language).toBe("en");
    expect(profile.contentKind).toBe("code_or_technical");
  });

  it("detects Vietnamese quantitative finance document as language=vi and contentKind=formula_or_quantitative", () => {
    const profile = analyzeDocumentProfile("Phân tích tài chính NPV và IRR", [
      {
        index: 1,
        label: "Mục 1",
        text: "Giá trị hiện tại ròng (NPV) được tính theo công thức NPV = ∑ CF_t / (1 + WACC)^t - C0. Dự án được chấp nhận khi NPV > 0 và IRR > WACC.",
      },
    ]);
    expect(profile.language).toBe("vi");
    expect(profile.contentKind).toBe("formula_or_quantitative");
  });
});

