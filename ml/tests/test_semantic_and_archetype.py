import json
from pathlib import Path
from distilled_semantic_embedder import (
    ARCHETYPE_FEATURE_NAMES,
    ARCHETYPE_LABELS,
    EMBEDDING_DIM,
    train_all_horizon1,
)


def test_crosslingual_semantic_embedder_and_archetype_ml_exports(tmp_path: Path):
    emb_web = tmp_path / "semantic-embed-weights.json"
    arch_web = tmp_path / "archetype-weights.json"
    res = train_all_horizon1(
        out_dir=tmp_path / "artifacts",
        embed_web_path=emb_web,
        archetype_web_path=arch_web,
    )

    assert emb_web.exists()
    assert arch_web.exists()

    emb = res["semantic_embed"]
    # Held-out cross-lingual EN <-> VI retrieval must dramatically outperform random word hashing!
    assert emb["distilled_semantic_recall_at_1"] >= emb["random_hash_recall_at_1"] + 0.45
    assert emb["distilled_semantic_recall_at_1"] >= 0.75
    assert emb["distilled_semantic_mrr"] >= 0.82

    emb_payload = json.loads(emb_web.read_text(encoding="utf-8"))
    assert emb_payload["embedding_dim"] == EMBEDDING_DIM
    assert emb_payload["concept_dim"] + emb_payload["hash_dim"] == EMBEDDING_DIM

    arch = res["archetype"]
    assert arch["group_overlap_train_test"] == 0
    assert 0.86 <= arch["test_macro_f1"] < 1.0
    assert arch["classes"] == ARCHETYPE_LABELS
    arch_payload = json.loads(arch_web.read_text(encoding="utf-8"))
    assert arch_payload["feature_names"] == ARCHETYPE_FEATURE_NAMES
    assert len(arch_payload["coef"]) == 6
