import json
from pathlib import Path
from autonomous_study_models import (
    RERANKER_FEATURE_NAMES,
    SALIENCE_LABELS,
    extract_reranker_features,
    train_all_autonomous_models,
)
from qlora_slm_pipeline import TASK_TYPES, validate_and_export_qlora_dataset


def test_salience_and_reranker_training_zero_leakage_and_weight_exports(tmp_path: Path):
    sal_web = tmp_path / "salience-weights.json"
    rer_web = tmp_path / "reranker-weights.json"
    summary = train_all_autonomous_models(
        out_dir=tmp_path / "artifacts",
        salience_web_path=sal_web,
        reranker_web_path=rer_web,
    )

    assert sal_web.exists()
    assert rer_web.exists()

    sal = summary["salience"]
    assert sal["leakage_overlap_train_test"] == 0
    assert sal["test_macro_f1"] >= 0.85
    assert sal["classes"] == SALIENCE_LABELS
    sal_payload = json.loads(sal_web.read_text(encoding="utf-8"))
    assert len(sal_payload["coef"]) == 6
    assert sal_payload["role_weights"]["trap_exception"] > sal_payload["role_weights"]["boilerplate"]

    rer = summary["reranker"]
    assert rer["query_overlap_train_test"] == 0
    assert rer["trained_reranker_hit_at_1"] > rer["baseline_lexical_hit_at_1"]
    assert rer["trained_reranker_hit_at_1"] >= 0.90
    assert rer["test_roc_auc"] >= 0.94
    rer_payload = json.loads(rer_web.read_text(encoding="utf-8"))
    assert rer_payload["feature_names"] == RERANKER_FEATURE_NAMES
    assert len(rer_payload["coef"]) == 10
    assert all(w >= 0.0 for w in rer_payload["coef"])


def test_answer_type_features_boost_age_and_legal_passages():
    q = "Người bao nhiêu tuổi bị xử phạt về mọi vi phạm hành chính theo quy định?"
    f_gold = extract_reranker_features(
        q,
        "Điều 5: Đối tượng bị xử phạt",
        "Theo Điều 5 Luật Xử lý vi phạm hành chính, người từ đủ 16 tuổi trở lên bị xử phạt về mọi vi phạm hành chính.",
    )
    f_distractor = extract_reranker_features(
        q,
        "Mục mở đầu",
        "Xử phạt vi phạm hành chính là công cụ răn đe các hành vi vi phạm hành chính theo quy định hiện hành.",
    )
    # Index 4 = age_quantity_affinity, Index 5 = statutory_article_affinity
    assert f_gold[4] == 1.0 and f_distractor[4] == 0.0


def test_qlora_distillation_dataset_zero_doc_overlap_and_valid_schemas(tmp_path: Path):
    stats = validate_and_export_qlora_dataset(tmp_path)
    assert stats["doc_overlap_train_eval"] == 0
    assert stats["schema_valid_ratio"] == 1.0
    assert stats["tasks"] == TASK_TYPES
    assert (tmp_path / "qlora_sft_dataset.jsonl").exists()
    assert (tmp_path / "qlora_sft_stats.json").exists()

