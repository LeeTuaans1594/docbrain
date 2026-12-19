import json
from pathlib import Path

import numpy as np

from docbrain_corpus import (
    ARCHETYPE_LABELS,
    DOMAIN_LABELS,
    RERANKER_FEATURE_NAMES,
    SALIENCE_LABELS,
    extract_reranker_features,
    extract_structural_features,
)
from docbrain_net import (
    exact_tfidf_matrix,
    softmax,
    train_and_evaluate_docbrain_net,
)


def test_sklearn_pipeline_zero_leakage_5models_and_wild_holdout(tmp_path: Path):
    web_bundle_path = tmp_path / "docbrain-net-weights.json"
    rep = train_and_evaluate_docbrain_net(tmp_path / "artifacts", web_bundle_path)

    assert web_bundle_path.exists()
    assert (tmp_path / "artifacts" / "docbrain_net_report.json").exists()
    assert (tmp_path / "artifacts" / "benchmark_5models_sklearn.json").exists()

    # 1. Strict Zero-Leakage Gate
    for k, v in rep["zero_leakage_audit"].items():  # type: ignore[union-attr]
        assert v == 0, f"Expected zero leakage on {k}, got {v}"

    # 2. Bundle Size & 5 Classic scikit-learn Models Benchmark Gate
    assert rep["web_bundle_kb"] <= 420.0  # type: ignore[operator]
    bench = rep["sklearn_5model_benchmark"]  # type: ignore[index]
    assert len(bench) == 5

    # 3. Clean Held-Out Split & Real-World Wild Holdout Generalization Gate
    hm = rep["heldout_test_metrics"]  # type: ignore[index]
    assert 0.88 <= hm["domain_test_macro_f1"] < 0.995
    assert hm["archetype_test_macro_f1"] >= 0.92
    assert hm["ood_noise_roc_auc"] >= 0.95

    wm = rep["real_world_wild_holdout_metrics"]  # type: ignore[index]
    assert wm["sample_count"] >= 40
    assert wm["wild_domain_macro_f1"] >= 0.80
    assert wm["wild_archetype_accuracy"] >= 0.78

    # 4. Sentence Salience & Retrieval Utility Gate
    sm = rep["sentence_salience_metrics"]  # type: ignore[index]
    assert sm["test_macro_f1"] >= 0.82
    assert sm["long_page_38pct_salience_retention"] >= 0.90
    assert sm["long_page_38pct_salience_retention"] > sm["long_page_38pct_naive_slice_retention"] + 0.40

    ru = rep["retrieval_utility_metrics"]  # type: ignore[index]
    assert ru["reranker_hit_at_1"] >= 0.95
    assert ru["reranker_hit_at_1"] > ru["lexical_baseline_hit_at_1"]
    assert ru["bilingual_projection_recall_at_1"] >= 0.75
    assert ru["bilingual_projection_recall_at_1"] > ru["random_hash_crosslingual_recall_at_1"] * 10

    # 5. Clean Readable Linear Weights Schema
    bundle = json.loads(web_bundle_path.read_text(encoding="utf-8"))
    assert bundle["model_name"] == "DocBrain-ML"
    assert bundle["macro_routing"]["domain_labels"] == DOMAIN_LABELS
    assert bundle["macro_routing"]["archetype_labels"] == ARCHETYPE_LABELS
    assert bundle["micro_salience"]["role_labels"] == SALIENCE_LABELS
    assert bundle["reranker"]["feature_names"] == RERANKER_FEATURE_NAMES


def test_exported_linear_weights_route_real_domains_and_isolate_noise():
    bundle_path = Path(__file__).resolve().parents[2] / "web" / "src" / "features" / "analyzer" / "docbrain-net-weights.json"
    assert bundle_path.exists(), "Run ml/src/docbrain_net.py first to export docbrain-net-weights.json"
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    m = bundle["macro_routing"]

    t2i = {t: i for i, t in enumerate(m["vocab"])}
    idf = np.array(m["idf"], dtype=np.float32)
    Wd = np.array(m["W_domain"], dtype=np.float32)
    bd = np.array(m["b_domain"], dtype=np.float32)

    cases = [
        ("Chỉ mục HNSW cơ sở dữ liệu vector pgvector và mô hình ngôn ngữ RAG phần mềm máy tính.", "cntt"),
        ("Giải tích toán học tích phân đạo hàm và đại số tuyến tính ma trận trị riêng.", "toan"),
        ("Macroeconomics monetary policy inflation corporate finance NPV discounted cash flow.", "kinh-te"),
        ("Đề cương Giáo dục quốc phòng và an ninh QP10 bảo vệ an ninh mạng và trật tự an toàn giao thông.", "quoc-phong"),
        ("Hướng dẫn thủ tục cập nhật hồ sơ sinh viên trên cổng thông tin đào tạo và phúc khảo điểm thi.", "hanh-chinh"),
        ("TOEIC Reading grammar relative clauses conditional sentences and IELTS academic essay writing.", "ngoai-ngu"),
        ("Dược lý học lâm sàng dược động học hấp thu chuyển hóa gan thải trừ thận và phác đồ kháng sinh.", "y-duoc"),
        ("haha hihi hôm nay rủ nhau đi uống trà sữa trân châu chốt đơn giảm giá siêu sale", "khac"),
    ]
    for text, expected_dom in cases:
        x_lex = exact_tfidf_matrix([text], t2i, idf)
        x_str = extract_structural_features(6, 1200.0, 0.0, text)[None, :] * float(m["structural_scale"])
        x = np.hstack([x_lex, x_str]).astype(np.float32)
        probs = softmax(x @ Wd.T + bd)[0]
        pred_dom = m["domain_labels"][int(np.argmax(probs))]
        assert pred_dom == expected_dom, f"Expected {expected_dom}, got {pred_dom} for: {text}"

    f_gold = extract_reranker_features(
        "Người bao nhiêu tuổi bị xử phạt về mọi vi phạm hành chính?",
        "Điều 5",
        "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm.",
        0.95,
    )
    assert len(f_gold) == 11 and f_gold[4] == 1.0
