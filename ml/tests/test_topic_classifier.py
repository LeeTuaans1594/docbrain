from pathlib import Path
from topic_classifier import build_topic_pipeline, BUILTIN_CORPUS, normalize_text, predict_with_ood_gate, train_and_evaluate


def test_topic_classifier_trains_and_routes_academic_vs_noise(tmp_path: Path):
    rep = train_and_evaluate(tmp_path)
    assert rep["train_accuracy"] >= 0.95
    assert (tmp_path / "topic_model.joblib").exists()

    pipe = build_topic_pipeline()
    pipe.fit([normalize_text(t) for t, _ in BUILTIN_CORPUS], [y for _, y in BUILTIN_CORPUS])

    preds = predict_with_ood_gate(
        pipe,
        [
            "Đạo hàm và tích phân của hàm số liên tục trên đoạn đóng cùng ma trận đại số tuyến tính.",
            "Hệ thống cơ sở dữ liệu vector pgvector và mô hình ngôn ngữ lớn RAG trong trí tuệ nhân tạo.",
            "haha hihi hôm nay đi uống trà sữa bla bla asdf",
            "abc",
        ],
    )
    assert preds[0]["category"] == "toan"
    assert preds[0]["is_noise"] is False
    assert preds[1]["category"] == "cntt"
    assert preds[2]["category"] == "khac"
    assert preds[2]["is_noise"] is True
    assert preds[3]["category"] == "khac"
    assert preds[3]["is_noise"] is True

