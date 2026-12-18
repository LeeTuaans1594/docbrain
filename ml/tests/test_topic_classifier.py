from pathlib import Path
from topic_classifier import (
    BUILTIN_CORPUS,
    TOPIC_LABELS,
    build_topic_pipeline,
    normalize_text,
    predict_with_ood_gate,
    train_and_evaluate,
)


def test_ml01_ml05_10class_dataset_and_web_weight_export(tmp_path: Path):
    web_weights_file = tmp_path / "ml-weights.json"
    rep = train_and_evaluate(tmp_path, web_weights_path=web_weights_file)
    assert (tmp_path / "dataset_stats.json").exists()
    assert (tmp_path / "benchmark_comparison.json").exists()
    assert (tmp_path / "topic_metrics.json").exists()
    assert (tmp_path / "topic_model.joblib").exists()
    assert web_weights_file.exists()
    assert len(TOPIC_LABELS) == 10
    assert rep["num_samples"] == 2000
    assert len(rep["benchmarks"]) == 4
    assert 0.86 <= rep["test_macro_f1"] < 1.0
    assert rep["train_accuracy"] >= 0.98
    assert len(rep["test_confusion_matrix"]) == 10
    assert rep["exported_web_features"] >= 500


def test_topic_classifier_routes_all_10_domains_and_isolates_noise():
    pipe = build_topic_pipeline()
    pipe.fit([normalize_text(t) for t, _ in BUILTIN_CORPUS], [y for _, y in BUILTIN_CORPUS])

    preds = predict_with_ood_gate(
        pipe,
        [
            "Đạo hàm và tích phân của hàm số liên tục trên đoạn đóng cùng ma trận đại số tuyến tính.",
            "Hệ thống cơ sở dữ liệu vector pgvector và mô hình ngôn ngữ lớn RAG trong trí tuệ nhân tạo.",
            "Macroeconomics central bank monetary policy inflation GDP and supply demand equilibrium.",
            "Photosynthesis cellular respiration chemical reaction thermodynamics and molecular genetics.",
            "Bộ luật dân sự, hiến pháp, hợp đồng thuê tài sản và phương pháp nghiên cứu xã hội học.",
            "Đề cương Giáo dục quốc phòng và an ninh QP10: an ninh mạng, trật tự an toàn giao thông đường bộ.",
            "Hướng dẫn cập nhật thông tin cơ sở sinh viên trên cổng thông tin đào tạo và nộp biểu mẫu học vụ.",
            "TOEIC Reading Part 5 incomplete sentences grammar relative clauses and IELTS academic vocabulary.",
            "Dược lý học lâm sàng, giải phẫu sinh lý tim mạch, chỉ số huyết áp và phác đồ kháng sinh.",
            "haha hihi hôm nay đi uống trà sữa bla bla asdf",
            "abc",
        ],
    )
    assert preds[0]["category"] == "toan" and preds[0]["is_noise"] is False
    assert preds[1]["category"] == "cntt" and preds[1]["is_noise"] is False
    assert preds[2]["category"] == "kinh-te" and preds[2]["is_noise"] is False
    assert preds[3]["category"] == "khoa-hoc" and preds[3]["is_noise"] is False
    assert preds[4]["category"] == "xa-hoi" and preds[4]["is_noise"] is False
    assert preds[5]["category"] == "quoc-phong" and preds[5]["is_noise"] is False
    assert preds[6]["category"] == "hanh-chinh" and preds[6]["is_noise"] is False
    assert preds[7]["category"] == "ngoai-ngu" and preds[7]["is_noise"] is False
    assert preds[8]["category"] == "y-duoc" and preds[8]["is_noise"] is False
    assert preds[9]["category"] == "khac" and preds[9]["is_noise"] is True
    assert preds[10]["category"] == "khac" and preds[10]["is_noise"] is True
