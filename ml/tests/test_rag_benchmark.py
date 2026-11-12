from pathlib import Path
from rag_benchmark import run_rag_benchmark


def test_ml06_rag_benchmark_proves_domain_hybrid_rrf_superiority(tmp_path: Path):
    rep = run_rag_benchmark(tmp_path)
    assert (tmp_path / "rag_metrics.json").exists()
    assert rep["num_queries"] == 60
    methods = rep["methods"]

    exact = methods["lexical_exact_tfidf"]
    unacc = methods["lexical_unaccent_bm25"]
    dense = methods["dense_semantic_vector"]
    proposed = methods["docbrain_domain_hybrid_rrf"]

    # 1. Proposed Domain-Aware Hybrid RRF must outperform all baselines on MRR@5 and NDCG@5
    assert proposed["mrr_at_5"] > exact["mrr_at_5"]
    assert proposed["mrr_at_5"] >= unacc["mrr_at_5"]
    assert proposed["mrr_at_5"] > dense["mrr_at_5"]
    assert proposed["ndcg_at_5"] >= 0.92
    assert proposed["recall_at_3"] >= 0.95

    # 2. On no-diacritic Vietnamese queries, Exact Lexical collapses while Unaccent & Proposed excel
    assert (
        proposed["breakdown_by_query_type"]["vi_no_diacritic"]["recall_at_1"]
        > exact["breakdown_by_query_type"]["vi_no_diacritic"]["recall_at_1"] + 0.35
    )

