import { describe, expect, it } from "vitest";
import { classifyDocumentText, predictWithTrainedMlWeights } from "./classifier";

describe("F17 / ML04 / ML05 classifyDocumentText & trained ML weights", () => {
  it("executes mathematical TF-IDF + LogisticRegression inference from exported ml-weights.json (ML05)", () => {
    const mathPred = predictWithTrainedMlWeights(
      "Định lý cơ bản của giải tích Newton-Leibniz tính tích phân xác định, đạo hàm riêng và ma trận khả nghịch",
    );
    expect(mathPred.category).toBe("toan");
    expect(mathPred.probability).toBeGreaterThan(0.5);

    const csPred = predictWithTrainedMlWeights(
      "Kiến trúc hệ thống cơ sở dữ liệu vector pgvector, thuật toán học máy machine learning và mạng nơ-ron",
    );
    expect(csPred.category).toBe("cntt");
    expect(csPred.probability).toBeGreaterThan(0.5);
  });
  it("classifies mathematics textbook into `toan`", () => {
    const res = classifyDocumentText(
      "Giao-trinh-Giai-tich-va-Dai-so-tuyen-tinh.pdf",
      "Chương 1: Giới hạn, đạo hàm và tích phân của hàm số một biến. Định lý Newton-Leibniz, ma trận và không gian vectơ.",
    );
    expect(res.category).toBe("toan");
    expect(res.isNoise).toBe(false);
    expect(res.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it("classifies software & AI architecture documents into `cntt`", () => {
    const res = classifyDocumentText(
      "Phân Tích Dự Án NeuroVault",
      "Báo cáo kiến trúc hệ thống, cơ sở dữ liệu vector embedding, thuật toán tìm kiếm RAG và mô hình ngôn ngữ.",
    );
    expect(res.category).toBe("cntt");
    expect(res.isNoise).toBe(false);
  });

  it("classifies economics & finance documents into `kinh-te`", () => {
    const res = classifyDocumentText(
      "Kinh-te-vi-mo-va-Tai-chinh-doanh-nghiep.docx",
      "Phân tích quy luật cung cầu trên thị trường, chỉ số GDP, lạm phát, lãi suất ngân hàng và quản trị kinh doanh.",
    );
    expect(res.category).toBe("kinh-te");
    expect(res.isNoise).toBe(false);
  });

  it("classifies natural sciences & physics/biology documents into `khoa-hoc`", () => {
    const res = classifyDocumentText(
      "Sinh-hoc-phan-tu-va-Hoa-hoc.pdf",
      "Cấu trúc tế bào, di truyền học phân tử, phản ứng hóa học và định luật nhiệt động lực học trong vật lý.",
    );
    expect(res.category).toBe("khoa-hoc");
    expect(res.isNoise).toBe(false);
  });

  it("classifies law & social sciences documents into `xa-hoi`", () => {
    const res = classifyDocumentText(
      "Dai-cuong-Phap-luat-va-Triet-hoc.docx",
      "Hiến pháp, bộ luật dân sự, quyền dân sự, lịch sử văn minh và các học thuyết triết học xã hội học.",
    );
    expect(res.category).toBe("xa-hoi");
    expect(res.isNoise).toBe(false);
  });

  it("dynamically classifies non-default real-world documents (e.g. Gym workout plan, IELTS, Chess) without hardcoding default categories", () => {
    const gym = classifyDocumentText(
      "Giao-an-tap-Gym-Hypertrophy-12-tuan.docx",
      "Chương 1: Lịch tập Push Pull Legs 6 buổi/tuần trong Gym. Nguyên lý quá tải lũy tiến (Hypertrophy), bài tập Squat, Deadlift, Bench Press và chế độ dinh dưỡng tính calo, macro protein.",
    );
    expect(gym.category).not.toBe("khac");
    expect(gym.isNoise).toBe(false);
    expect(gym.shortLabel?.toLowerCase()).toContain("gym");

    const ielts = classifyDocumentText(
      "Cam-nang-luyen-thi-IELTS-Grammar-Vocabulary.pdf",
      "Chương 1: Tổng hợp ngữ pháp trọng tâm, từ vựng học thuật theo chủ đề Grammar Vocabulary và chiến thuật làm bài Reading Comprehension đạt band 8.0 IELTS.",
    );
    expect(ielts.category).not.toBe("khac");
    expect(ielts.isNoise).toBe(false);
    expect(ielts.shortLabel?.toLowerCase()).toContain("ielts");

    const chess = classifyDocumentText(
      "Giao-trinh-Khai-cuoc-Co-vua.docx",
      "Bài 1: Nguyên lý kiểm soát khu vực trung tâm bàn cờ vua trong giai đoạn khai cuộc. Cách phát triển quân Mã và Tượng hiệu quả, bảo vệ Vua bằng nước nhập thành sớm.",
    );
    expect(chess.category).not.toBe("khac");
    expect(chess.isNoise).toBe(false);
  });

  it("places unclassifiable or unrecognized text into `khac` (`Khác`) when no valid domain matches", () => {
    const res = classifyDocumentText(
      "file-khong-ro-loai-123.docx",
      "Một vài dòng ghi chép rời rạc không thuộc bất kỳ lĩnh vực chuyên môn hay chủ đề xác định nào trên thị trường hiện tại.",
    );
    expect(res.category).toBe("khac");
    expect(res.shortLabel).toBe("Khác");
    expect(res.isNoise).toBe(true);
  });

  it("isolates gibberish / random non-academic text into `khac` (`Khác`) with isNoise=true", () => {
    const res = classifyDocumentText(
      "ghi-chu-tu-do.pdf",
      "haha hihi bla bla hôm nay đi chơi uống trà sữa vui quá không có gì hết asdf qwerty",
    );
    expect(res.category).toBe("khac");
    expect(res.shortLabel).toBe("Khác");
    expect(res.isNoise).toBe(true);
  });
});
