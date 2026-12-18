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
    dequantize_matrix_int8,
    exact_tfidf_matrix,
    softmax,
    train_and_evaluate_docbrain_net,
)


def test_docbrain_net_unified_pipeline_zero_leakage_and_int8_export(tmp_path: Path):
    web_bundle_path = tmp_path / "docbrain-net-weights.json"
    rep = train_and_evaluate_docbrain_net(tmp_path / "artifacts", web_bundle_path)

    assert web_bundle_path.exists()
    assert (tmp_path / "artifacts" / "docbrain_net_report.json").exists()
    assert (tmp_path / "artifacts" / "benchmark_6models.json").exists()
    assert (tmp_path / "artifacts" / "ablation_study.json").exists()

    # 1. Strict Zero-Leakage Gate
    for k, v in rep["zero_leakage_audit"].items():  # type: ignore[union-attr]
        assert v == 0, f"Expected zero leakage on {k}, got {v}"

    # 2. Multi-Task Efficiency & Int8 Quantization Gate
    pe = rep["parameter_efficiency"]  # type: ignore[index]
    assert pe["multitask_param_reduction_pct"] >= 48.0  # type: ignore[index]

    qa = rep["quantization_ablation"]  # type: ignore[index]
    assert qa["matrix_compression_reduction_pct"] >= 80.0  # type: ignore[index]
    assert qa["total_unified_web_bundle_kb"] <= 450.0  # type: ignore[index]
    assert abs(qa["domain_f1_delta_int8_vs_fp32"]) <= 0.01  # type: ignore[index]
    assert abs(qa["salience_f1_delta_int8_vs_fp32"]) <= 0.01  # type: ignore[index]

    # 3. Held-Out Accuracy & Calibration Gate (Realistic < 1.0 domain generalization, no synthetic memorization)
    mm = rep["macro_heldout_metrics"]  # type: ignore[index]
    assert 0.88 <= mm["domain_test_macro_f1_int8"] < 0.995  # type: ignore[index]
    assert mm["archetype_test_macro_f1_int8"] >= 0.92  # type: ignore[index]
    assert mm["joint_exact_match_int8"] >= 0.85  # type: ignore[index]

    cal = rep["calibration_and_ood"]  # type: ignore[index]
    assert cal["domain_ece_calibrated"] < cal["domain_ece_uncalibrated"]  # type: ignore[index]
    assert cal["ood_noise_detection_roc_auc"] >= 0.95  # type: ignore[index]

    sm = rep["micro_salience_metrics"]  # type: ignore[index]
    assert sm["test_macro_f1_int8"] >= 0.82  # type: ignore[index]
    assert sm["ece_after_temp_scaling"] < sm["ece_before_temp_scaling"]  # type: ignore[index]

    # 4. Downstream Utility Proofs
    du = rep["downstream_utility_benchmarks"]  # type: ignore[index]
    comp = du["long_page_compression_38pct_budget"]  # type: ignore[index]
    assert comp["docbrain_net_salience_retention"] >= 0.90  # type: ignore[index]
    assert comp["docbrain_net_salience_retention"] > comp["naive_prefix_slice_retention"] + 0.40  # type: ignore[index]

    rer = du["answer_type_salience_reranker"]  # type: ignore[index]
    assert rer["docbrain_net_reranker_hit_at_1"] >= 0.95  # type: ignore[index]
    assert rer["docbrain_net_reranker_hit_at_1"] > rer["lexical_baseline_hit_at_1"]  # type: ignore[index]

    bi = du["bilingual_768d_crosslingual_retrieval"]  # type: ignore[index]
    assert bi["docbrain_net_int8_recall_at_1"] >= 0.75  # type: ignore[index]
    assert bi["docbrain_net_int8_recall_at_1"] > bi["random_hash_recall_at_1"] * 10  # type: ignore[index]

    # 5. Bundle Schema Integrity
    bundle = json.loads(web_bundle_path.read_text(encoding="utf-8"))
    assert bundle["model_name"] == "DocBrain-Net"
    assert bundle["macro_multitask"]["domain_labels"] == DOMAIN_LABELS
    assert bundle["macro_multitask"]["archetype_labels"] == ARCHETYPE_LABELS
    assert bundle["micro_salience"]["role_labels"] == SALIENCE_LABELS
    assert bundle["reranker"]["feature_names"] == RERANKER_FEATURE_NAMES


def test_exported_int8_bundle_routes_real_domains_and_isolates_ood():
    bundle_path = Path(__file__).resolve().parents[2] / "web" / "src" / "features" / "analyzer" / "docbrain-net-weights.json"
    assert bundle_path.exists(), "Run ml/src/docbrain_net.py first to export docbrain-net-weights.json"
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    m = bundle["macro_multitask"]

    t2i = {t: i for i, t in enumerate(m["vocab"])}
    idf = np.array(m["idf"], dtype=np.float32)
    W1 = dequantize_matrix_int8(m["W1"])
    b1 = np.array(m["b1"], dtype=np.float32)
    Wd = dequantize_matrix_int8(m["W_domain"])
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
        h = np.maximum(0.0, x @ W1.T + b1)
        probs = softmax(h @ Wd.T + bd, float(m["temperature_domain"]))[0]
        pred_dom = m["domain_labels"][int(np.argmax(probs))]
        assert pred_dom == expected_dom, f"Expected {expected_dom}, got {pred_dom} for: {text}"

    # Reranker feature check
    f_gold = extract_reranker_features(
        "Người bao nhiêu tuổi bị xử phạt về mọi vi phạm hành chính?",
        "Điều 5",
        "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm.",
        0.95,
    )
    assert len(f_gold) == 11 and f_gold[4] == 1.0
