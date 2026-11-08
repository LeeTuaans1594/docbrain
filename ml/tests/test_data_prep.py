"""Tests for ml/src/data_prep.py — run offline: `ml/.venv/Scripts/python -m pytest ml/tests -q`."""
from __future__ import annotations

import sys
import unicodedata
from pathlib import Path

import pandas as pd
import pytest

SRC = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(SRC))

import data_prep as dp  # noqa: E402

FIXTURE = Path(__file__).parent / "fixtures" / "tiny_nli.csv"


def _row(p, h, label, lang="vi", source="s", split=None):
    return {"premise": p, "hypothesis": h, "label": label, "lang": lang, "source": source,
            "group": "p:" + dp.norm_key(p), "official_split": split}


def test_fixture_is_balanced_and_bilingual():
    raw = pd.read_csv(FIXTURE)
    core = raw[raw["lang_abv"].isin(["vi", "en"])].drop_duplicates(["premise", "hypothesis"])
    assert len(core) == 60
    assert core["label"].value_counts().to_dict() == {0: 20, 1: 20, 2: 20}
    assert core["lang_abv"].value_counts().to_dict() == {"vi": 30, "en": 30}


def test_clean_text_nfc_and_whitespace():
    decomposed = unicodedata.normalize("NFD", "  Tiếng   Việt ")
    out = dp.clean_text(decomposed)
    assert out == "Tiếng Việt"
    assert unicodedata.is_normalized("NFC", out)
    assert dp.clean_text(None) == "" and dp.clean_text(float("nan")) == ""


def test_load_watson_format():
    df = dp.load_watson_csv(FIXTURE, source="fixture")
    assert set(dp.COLUMNS) <= set(df.columns)
    assert len(df) == 62


def test_language_filter_and_invalid_labels():
    df = pd.DataFrame([_row("a", "b", 0, "vi"), _row("c", "d", 1, "fr"), _row("e", "", 2, "en"), _row("g", "h", 5, "en")])
    out, rep = dp.basic_clean(df, ["vi", "en"])
    assert out["premise"].tolist() == ["a"]
    assert rep["after_lang_filter"] == 3


def test_dedupe_exact_and_conflicting():
    df = pd.DataFrame([
        _row("Trời mưa.", "Đường ướt.", 0),
        _row("trời  mưa.", "đường ướt.", 0),        # duplicate (case/space-insensitive)
        _row("X là Y.", "X không là Y.", 2),
        _row("X là Y.", "X không là Y.", 0),          # conflicting label -> both dropped
    ])
    out, rep = dp.dedupe(df)
    assert len(out) == 1
    assert rep == {"dropped_conflicting_label": 2, "dropped_duplicates": 1}


def test_dedupe_prefers_official_test_copy():
    df = pd.DataFrame([_row("p", "h", 1, split="train"), _row("p", "h", 1, split="test")])
    out, _ = dp.dedupe(df)
    assert out["official_split"].tolist() == ["test"]


def test_group_forced_into_single_split_with_priority():
    # same premise in official train and official test -> whole group goes to test
    df = pd.DataFrame([_row("p1", "h1", 0, split="train"), _row("p1", "h2", 1, split="test"),
                       _row("p2", "h3", 2, split="train")])
    out = dp.assign_splits(df, 0.1, 0.1, seed=1)
    assert out.loc[out["premise"] == "p1", "split"].unique().tolist() == ["test"]
    assert out.attrs["rows_moved_for_leakage"] == 1
    dp.check_no_leakage(out)


def _args(tmp_path, *extra):
    return dp.parse_args(["--offline-fixture", "--out-dir", str(tmp_path), *extra])


def test_end_to_end_offline_fixture(tmp_path):
    dp.main(["--offline-fixture", "--out-dir", str(tmp_path)])
    parts = {s: pd.read_parquet(tmp_path / f"{s}.parquet") for s in ("train", "val", "test")}
    allp = pd.concat(parts.values())
    assert len(allp) == 60                       # 62 - 1 French - 1 duplicate
    assert set(allp["label"]) == {0, 1, 2}
    assert set(allp["lang"]) == {"vi", "en"}
    for s in ("val", "test"):                    # small languages still represented
        assert set(parts[s]["lang"]) == {"vi", "en"}
    # no premise in two splits
    seen = {}
    for s, d in parts.items():
        for g in d["group"]:
            assert seen.setdefault(g, s) == s
    assert (tmp_path / "stats.json").exists()


def test_split_is_deterministic(tmp_path):
    a, _ = dp.build(_args(tmp_path))
    b, _ = dp.build(_args(tmp_path))
    pd.testing.assert_frame_equal(a.reset_index(drop=True), b.reset_index(drop=True))


def test_sample_caps_rows_per_source(tmp_path):
    df, _ = dp.build(_args(tmp_path, "--sample", "20"))
    assert len(df) <= 20


def test_xnli_cross_lingual_grouping(monkeypatch):
    """vi translation and en original of the same XNLI row must share one group (no leakage)."""
    import datasets

    def fake_load(name, lang, split):
        en = {"premise": ["The cat sleeps.", "It rains."], "hypothesis": ["A cat rests.", "It is dry."], "label": [0, 2]}
        vi = {"premise": ["Con mèo ngủ.", "Trời mưa."], "hypothesis": ["Một con mèo nghỉ.", "Trời khô."], "label": [0, 2]}
        return datasets.Dataset.from_dict(en if lang == "en" else vi)

    monkeypatch.setattr(datasets, "load_dataset", fake_load)
    df = dp.load_xnli(["vi", "en"], train_per_lang=0, seed=0)
    assert set(df["official_split"]) == {"val", "test"}
    for split in ("val", "test"):
        part = df[df["official_split"] == split]
        vi_groups = part[part["lang"] == "vi"]["group"].tolist()
        en_groups = part[part["lang"] == "en"]["group"].tolist()
        assert vi_groups == en_groups == ["p:the cat sleeps.", "p:it rains."]
