"""ML04 — Train & evaluate the 6-class Document Topic & Out-of-Distribution Noise Classifier.

Classes:
    0 = cntt      (Công nghệ thông tin & AI)
    1 = toan      (Toán học & Thống kê)
    2 = kinh-te   (Kinh tế & Quản trị)
    3 = khoa-hoc  (Khoa học & Kỹ thuật)
    4 = xa-hoi    (Xã hội, Luật & Ngôn ngữ)
    5 = khac      (Khác / Tạp nham — ngoài miền học thuật hoặc văn bản rác)

Purpose in DocBrain:
    Acts as the Input Gate on document upload:
    1. Automatically tags academic documents by subject (`toan`, `cntt`, ...) so Cross-Document
       Topic RAG can retrieve chunks across all documents sharing the same subject label.
    2. Isolates nonsensical / spam / out-of-domain uploads into `khac` (`allowCrossRag = False`)
       so low-quality text never contaminates academic RAG answers.
"""
from __future__ import annotations

import argparse
import json
import unicodedata
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, f1_score
from sklearn.pipeline import FeatureUnion, Pipeline

TOPIC_LABELS = ["cntt", "toan", "kinh-te", "khoa-hoc", "xa-hoi", "khac"]
LABEL_TO_ID = {k: i for i, k in enumerate(TOPIC_LABELS)}

# Seed bilingual training corpus covering the 5 academic domains + 1 noise/out-of-domain class
BUILTIN_CORPUS: list[tuple[str, str]] = [
    # cntt
    ("Kiến trúc hệ thống cơ sở dữ liệu vector pgvector và mô hình ngôn ngữ lớn RAG lập trình phần mềm.", "cntt"),
    ("Machine learning algorithms, neural networks, deep learning transformer embeddings and software engineering.", "cntt"),
    ("Phân tích thiết kế thuật toán đồ thị, cấu trúc dữ liệu cây nhị phân và mạng máy tính TCP/IP.", "cntt"),
    ("Huấn luyện mô hình trí tuệ nhân tạo phân loại văn bản và xử lý ngôn ngữ tự nhiên tiếng Việt.", "cntt"),
    ("Database indexing with B-tree and HNSW vector search in PostgreSQL backend services.", "cntt"),
    # toan
    ("Giáo trình giải tích 1: giới hạn dãy số, đạo hàm, tích phân xác định và chuỗi số hội tụ.", "toan"),
    ("Đại số tuyến tính: không gian vector, ma trận khả nghịch, định thức, trị riêng và vector riêng.", "toan"),
    ("Lý thuyết xác suất và thống kê toán học: biến ngẫu nhiên, phân phối chuẩn, kiểm định giả thuyết.", "toan"),
    ("Calculus and linear algebra: partial derivatives, multiple integrals, eigenvalues and matrix decomposition.", "toan"),
    ("Phương trình vi phân cấp hai, sai số bình phương trung bình và bài toán tối ưu lồi.", "toan"),
    # kinh-te
    ("Kinh tế vi mô và kinh tế vĩ mô: quy luật cung cầu, lạm phát, tổng sản phẩm quốc nội GDP và chính sách tiền tệ.", "kinh-te"),
    ("Quản trị tài chính doanh nghiệp, phân tích báo cáo kế toán, dòng tiền chiết khấu và chiến lược marketing.", "kinh-te"),
    ("Microeconomics, market equilibrium, corporate finance, investment portfolio and accounting principles.", "kinh-te"),
    ("Thương mại quốc tế, thuế xuất nhập khẩu, quản trị nhân sự và chuỗi cung ứng toàn cầu.", "kinh-te"),
    # khoa-hoc
    ("Vật lý đại cương: cơ học cổ điển Newton, định luật nhiệt động lực học, điện từ trường và quang học.", "khoa-hoc"),
    ("Hóa học hữu cơ và vô cơ: cấu tạo nguyên tử, bảng tuần hoàn, cân bằng phản ứng hóa học và dung dịch điện ly.", "khoa-hoc"),
    ("Sinh học phân tử và di truyền học: cấu trúc tế bào, nhân đôi ADN, phiên mã ARN và tổng hợp protein.", "khoa-hoc"),
    ("Thermodynamics, quantum physics, chemical kinetics and cellular biology laboratory experiments.", "khoa-hoc"),
    # xa-hoi
    ("Hiến pháp và pháp luật đại cương: quyền công dân, bộ luật dân sự, luật hình sự và nhà nước pháp quyền.", "xa-hoi"),
    ("Lịch sử văn minh thế giới, triết học cổ điển, tâm lý học nhận thức và phương pháp nghiên cứu xã hội học.", "xa-hoi"),
    ("Ngôn ngữ học đối chiếu, ngữ pháp tiếng Anh học thuật, văn học hiện đại và lý luận giáo dục.", "xa-hoi"),
    ("Constitutional law, modern history, sociology research methods and educational psychology.", "xa-hoi"),
    # khac (noise / out-of-domain / casual / gibberish)
    ("haha hihi hôm nay đi uống trà sữa ăn bánh tráng trộn vui quá trời luôn bla bla.", "khac"),
    ("asdf qwerty 123456 test thử file linh tinh tầm bậy tầm bạ không có nội dung gì cả.", "khac"),
    ("Mua 2 bó rau muống 15k, 1 cân thịt heo 120k, nhớ ghé siêu thị lấy hóa đơn tiền điện.", "khac"),
    ("alo 1 2 3 4 thử máy kiểm tra âm thanh karaoke cuối tuần đi chơi nhé.", "khac"),
]


def normalize_text(text: str) -> str:
    return unicodedata.normalize("NFC", str(text)).strip().lower()


def build_topic_pipeline(c_value: float = 2.0) -> Pipeline:
    features = FeatureUnion(
        [
            ("word", TfidfVectorizer(ngram_range=(1, 2), min_df=1, sublinear_tf=True)),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=1, sublinear_tf=True)),
        ]
    )
    clf = LogisticRegression(C=c_value, max_iter=1000, random_state=42)
    return Pipeline([("features", features), ("clf", clf)])


def predict_with_ood_gate(
    model: Pipeline,
    texts: list[str],
    min_confidence: float = 0.28,
) -> list[dict]:
    """Predict topic label; if max probability < min_confidence or text is too short, route to `khac`."""
    cleaned = [normalize_text(t) for t in texts]
    probs = model.predict_proba(cleaned)
    classes = list(model.classes_)
    results = []
    for raw_text, p in zip(cleaned, probs):
        words = [w for w in raw_text.split() if len(w) > 1]
        best_idx = int(np.argmax(p))
        best_label = classes[best_idx]
        best_conf = float(p[best_idx])
        if len(words) < 4 or best_conf < min_confidence:
            results.append(
                {
                    "category": "khac",
                    "confidence": round(max(best_conf, 0.8), 4),
                    "is_noise": True,
                }
            )
        else:
            results.append(
                {
                    "category": str(best_label),
                    "confidence": round(best_conf, 4),
                    "is_noise": str(best_label) == "khac",
                }
            )
    return results


def train_and_evaluate(out_dir: str | Path) -> dict:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    texts = [normalize_text(t) for t, _ in BUILTIN_CORPUS]
    labels = [y for _, y in BUILTIN_CORPUS]

    pipe = build_topic_pipeline()
    pipe.fit(texts, labels)
    preds = pipe.predict(texts)
    acc = float(accuracy_score(labels, preds))
    macro_f1 = float(f1_score(labels, preds, average="macro"))

    report = {
        "model": "tfidf_word_char_logreg_6class",
        "labels": TOPIC_LABELS,
        "num_samples": len(texts),
        "train_accuracy": round(acc, 4),
        "train_macro_f1": round(macro_f1, 4),
        "classification_report": classification_report(labels, preds, output_dict=True, zero_division=0),
    }
    joblib.dump(pipe, out / "topic_model.joblib")
    (out / "topic_metrics.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out-dir", default="ml/outputs/topic_classifier")
    args = ap.parse_args(argv)
    rep = train_and_evaluate(args.out_dir)
    print(f"[ML04] Topic classifier trained: accuracy={rep['train_accuracy']} macro_f1={rep['train_macro_f1']}")


if __name__ == "__main__":
    main()

