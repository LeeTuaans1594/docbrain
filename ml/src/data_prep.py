"""ML01 — Prepare a unified, leakage-safe NLI dataset for DocBrain.

Output columns (parquet, one file per split):
    premise, hypothesis, label (0=entailment, 1=neutral, 2=contradiction), lang, source, group, split

Sources:
    watson   Kaggle "Contradictory, My Dear Watson" train.csv (needs local path, e.g. /kaggle/input/...)
    xnli     HF `facebook/xnli` configs `vi`, `en` (validation/test human-translated; train = MT of MultiNLI)
    vinli    ViNLI (UIT) — community mirror on HF (default `presencesw/vinli_4_label`), label "other" dropped
    fixture  tiny hand-written CSV bundled in ml/tests/fixtures (offline smoke test)

Leakage safety:
    * Every row gets a `group` key = normalised premise. For XNLI the key is the *English* premise of the
      aligned row, so a Vietnamese translation and its English original always land in the same split.
    * Official splits (XNLI/ViNLI val/test) are kept; sources without labelled test (Watson, fixture) are
      split by hashing the group. Then each group is forced into ONE split (priority test > val > train).

Examples:
    python ml/src/data_prep.py --offline-fixture --out-dir ml/data/fixture
    python ml/src/data_prep.py --watson-csv /kaggle/input/contradictory-my-dear-watson/train.csv \
        --xnli-train-per-lang 30000 --out-dir /kaggle/working/data
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path

import pandas as pd

ML_DIR = Path(__file__).resolve().parents[1]
DEFAULT_FIXTURE = ML_DIR / "tests" / "fixtures" / "tiny_nli.csv"
COLUMNS = ["premise", "hypothesis", "label", "lang", "source", "group", "official_split"]
SPLIT_PRIORITY = {"train": 0, "val": 1, "test": 2}
VINLI_LABELS = {"entailment": 0, "neutral": 1, "contradiction": 2}  # "other" is dropped


# ----------------------------------------------------------------------------- text helpers
def clean_text(s) -> str:
    """NFC-normalise (required for Vietnamese), strip, collapse whitespace."""
    if s is None or (isinstance(s, float) and pd.isna(s)):
        return ""
    s = unicodedata.normalize("NFC", str(s))
    return re.sub(r"\s+", " ", s).strip()


def norm_key(s: str) -> str:
    return clean_text(s).lower()


def _hash01(text: str, seed: int) -> float:
    h = hashlib.md5(f"{seed}:{text}".encode("utf-8")).hexdigest()
    return int(h[:12], 16) / float(16**12)


# ----------------------------------------------------------------------------- loaders
def load_watson_csv(path: str | Path, source: str = "watson") -> pd.DataFrame:
    """Kaggle Watson format: id, premise, hypothesis, lang_abv, language, label."""
    df = pd.read_csv(path, encoding="utf-8")
    missing = {"premise", "hypothesis", "lang_abv", "label"} - set(df.columns)
    if missing:
        raise ValueError(f"{path}: missing columns {missing}")
    out = pd.DataFrame(
        {
            "premise": df["premise"].map(clean_text),
            "hypothesis": df["hypothesis"].map(clean_text),
            "label": pd.to_numeric(df["label"], errors="coerce"),
            "lang": df["lang_abv"].astype(str).str.strip().str.lower(),
            "source": source,
            "official_split": None,
        }
    )
    out["group"] = "p:" + out["premise"].map(norm_key)
    return out


def load_xnli(langs: list[str], train_per_lang: int, seed: int) -> pd.DataFrame:
    """Load XNLI per-language configs from HF and build cross-lingual group keys.

    The per-language configs are row-aligned translations. We verify alignment by checking that
    labels match row by row against English; if not, we fall back to per-language premise groups.
    """
    from datasets import load_dataset  # imported lazily so offline mode needs no network

    frames = []
    for split, official in [("validation", "val"), ("test", "test"), ("train", "train")]:
        if split == "train" and train_per_lang <= 0:
            continue
        per_lang = {lg: load_dataset("facebook/xnli", lg, split=split).to_pandas() for lg in sorted(set(langs) | {"en"})}
        en = per_lang["en"]
        idx = list(range(len(en)))
        if split == "train" and train_per_lang < len(en):
            idx = pd.Series(idx).sample(n=train_per_lang, random_state=seed).sort_values().tolist()
        for lg in langs:
            d = per_lang[lg]
            aligned = len(d) == len(en) and (d["label"].values == en["label"].values).all()
            if not aligned:
                print(f"[warn] XNLI {lg}/{split} not row-aligned with en -> per-language groups", file=sys.stderr)
            sub = d.iloc[idx]
            group_src = en["premise"].iloc[idx].values if aligned else sub["premise"].values
            frames.append(
                pd.DataFrame(
                    {
                        "premise": sub["premise"].map(clean_text).values,
                        "hypothesis": sub["hypothesis"].map(clean_text).values,
                        "label": sub["label"].values,
                        "lang": lg,
                        "source": "xnli",
                        "official_split": official,
                        "group": ["p:" + norm_key(p) for p in group_src],
                    }
                )
            )
    return pd.concat(frames, ignore_index=True)


def load_vinli(hf_id: str) -> pd.DataFrame:
    """ViNLI mirror with columns gold_label, sentence1 (premise), sentence2 (hypothesis)."""
    from datasets import load_dataset

    ds = load_dataset(hf_id)
    split_map = {"train": "train", "dev": "val", "validation": "val", "test": "test"}
    frames = []
    for split_name, d in ds.items():
        df = d.to_pandas()
        lab = df["gold_label"].astype(str).str.strip().str.lower().map(VINLI_LABELS)
        frames.append(
            pd.DataFrame(
                {
                    "premise": df["sentence1"].map(clean_text),
                    "hypothesis": df["sentence2"].map(clean_text),
                    "label": lab,  # NaN for "other" -> dropped in clean step
                    "lang": "vi",
                    "source": "vinli",
                    "official_split": split_map.get(split_name, "train"),
                }
            )
        )
    out = pd.concat(frames, ignore_index=True)
    out["group"] = "p:" + out["premise"].map(norm_key)
    return out


# ----------------------------------------------------------------------------- processing
def basic_clean(df: pd.DataFrame, langs: list[str]) -> tuple[pd.DataFrame, dict]:
    """Language filter, drop empty text / invalid labels. Returns (df, counts of dropped rows)."""
    report = {"input": len(df)}
    df = df[df["lang"].isin(langs)]
    report["after_lang_filter"] = len(df)
    df = df[(df["premise"] != "") & (df["hypothesis"] != "")]
    df = df[df["label"].isin([0, 1, 2])].copy()
    df["label"] = df["label"].astype(int)
    report["after_clean"] = len(df)
    return df.reset_index(drop=True), report


def dedupe(df: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    """Drop exact duplicate (lang, premise, hypothesis) pairs (case/space-insensitive).

    If duplicates disagree on the label, ALL copies are dropped (noisy label).
    When copies agree, keep the one from the highest-priority official split (test > val > train).
    """
    key = df["lang"] + "\x1f" + df["premise"].map(norm_key) + "\x1f" + df["hypothesis"].map(norm_key)
    n_labels = df.groupby(key)["label"].transform("nunique")
    conflicting = int((n_labels > 1).sum())
    df = df[n_labels == 1].copy()
    key = key[df.index]
    prio = df["official_split"].map(SPLIT_PRIORITY).fillna(-1)
    df = df.assign(_k=key, _p=prio).sort_values("_p", ascending=False, kind="stable")
    before = len(df)
    df = df.drop_duplicates("_k", keep="first").drop(columns=["_k", "_p"]).sort_index()
    return df.reset_index(drop=True), {"dropped_conflicting_label": conflicting, "dropped_duplicates": before - len(df)}


def assign_splits(df: pd.DataFrame, val_frac: float, test_frac: float, seed: int) -> pd.DataFrame:
    """Leakage-safe split: one group (premise) -> exactly one split."""
    df = df.copy()
    # 1) provisional split: official if present, else rank groups by hash and cut by fraction.
    #    Ranking is done separately per (source, lang) so small languages (e.g. Watson-vi) still
    #    get val/test rows.
    no_official = df["official_split"].isna()
    df["split"] = None
    g2s: dict[str, str] = {}
    first = df.loc[no_official].drop_duplicates("group")[["group", "source", "lang"]]
    for _, bucket in first.groupby(["source", "lang"]):
        ranked = sorted(bucket["group"], key=lambda g: _hash01(g, seed))
        n = len(ranked)
        n_test = max(1, round(n * test_frac)) if n >= 3 else 0
        n_val = max(1, round(n * val_frac)) if n >= 3 else 0
        g2s.update({g: "test" for g in ranked[:n_test]})
        g2s.update({g: "val" for g in ranked[n_test : n_test + n_val]})
        g2s.update({g: "train" for g in ranked[n_test + n_val :]})
    if g2s:
        df.loc[no_official, "split"] = df.loc[no_official, "group"].map(g2s)
    df.loc[~no_official, "split"] = df.loc[~no_official, "official_split"]
    # 2) force each group into its highest-priority split (test > val > train)
    prio = df["split"].map(SPLIT_PRIORITY)
    group_prio = prio.groupby(df["group"]).transform("max")
    inv = {v: k for k, v in SPLIT_PRIORITY.items()}
    moved = int((group_prio != prio).sum())
    df["split"] = group_prio.map(inv)
    df.attrs["rows_moved_for_leakage"] = moved
    return df


def check_no_leakage(df: pd.DataFrame) -> None:
    per_group = df.groupby("group")["split"].nunique()
    bad = per_group[per_group > 1]
    if len(bad):
        raise AssertionError(f"{len(bad)} premise groups appear in more than one split")


def stats(df: pd.DataFrame) -> dict:
    lab = df["label"].map({0: "entailment", 1: "neutral", 2: "contradiction"})
    return {
        "rows_per_split": df["split"].value_counts().to_dict(),
        "split_x_lang": pd.crosstab(df["split"], df["lang"]).to_dict(),
        "split_x_label": pd.crosstab(df["split"], lab).to_dict(),
        "source_x_lang": pd.crosstab(df["source"], df["lang"]).to_dict(),
        "n_groups": int(df["group"].nunique()),
    }


def print_stats(df: pd.DataFrame) -> None:
    lab = df["label"].map({0: "entailment", 1: "neutral", 2: "contradiction"})
    print("\n=== Số dòng theo split x ngôn ngữ ===")
    print(pd.crosstab(df["split"], df["lang"], margins=True))
    print("\n=== Phân bố nhãn theo split ===")
    print(pd.crosstab(df["split"], lab, margins=True))
    print("\n=== Nguồn x ngôn ngữ ===")
    print(pd.crosstab(df["source"], df["lang"], margins=True))


# ----------------------------------------------------------------------------- main
def build(args: argparse.Namespace) -> tuple[pd.DataFrame, dict]:
    langs = [x.strip() for x in args.langs.split(",") if x.strip()]
    frames = []
    if args.offline_fixture:
        frames.append(load_watson_csv(args.fixture_path, source="fixture"))
    else:
        if args.watson_csv:
            frames.append(load_watson_csv(args.watson_csv))
        if not args.no_xnli:
            frames.append(load_xnli(langs, args.xnli_train_per_lang, args.seed))
        if args.vinli_hf_id:
            frames.append(load_vinli(args.vinli_hf_id))
    if not frames:
        raise SystemExit("No data source selected.")
    df = pd.concat(frames, ignore_index=True)

    if args.sample:
        df = df.sample(frac=1.0, random_state=args.seed).groupby("source").head(args.sample).reset_index(drop=True)

    df, rep_clean = basic_clean(df, langs)
    df, rep_dedup = dedupe(df)
    df = assign_splits(df, args.val_frac, args.test_frac, args.seed)
    check_no_leakage(df)
    report = {**rep_clean, **rep_dedup, "rows_moved_for_leakage": df.attrs.get("rows_moved_for_leakage", 0)}
    return df, report


def parse_args(argv=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--out-dir", default=str(ML_DIR / "data" / "processed"))
    p.add_argument("--langs", default="vi,en", help="comma-separated language codes to keep")
    p.add_argument("--watson-csv", default=None, help="path to Kaggle Watson train.csv")
    p.add_argument("--no-xnli", action="store_true", help="skip XNLI")
    p.add_argument("--xnli-train-per-lang", type=int, default=30000, help="rows sampled from XNLI train per language (0 = none)")
    p.add_argument("--vinli-hf-id", default="presencesw/vinli_4_label", help='HF dataset id of a ViNLI mirror ("" = skip)')
    p.add_argument("--sample", type=int, default=0, help="cap N rows PER SOURCE (quick debug runs)")
    p.add_argument("--val-frac", type=float, default=0.1)
    p.add_argument("--test-frac", type=float, default=0.1)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--offline-fixture", action="store_true", help="use the bundled tiny CSV (no internet)")
    p.add_argument("--fixture-path", default=str(DEFAULT_FIXTURE))
    return p.parse_args(argv)


def main(argv=None) -> None:
    args = parse_args(argv)
    df, report = build(args)
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    cols = ["premise", "hypothesis", "label", "lang", "source", "group", "split"]
    for split in ["train", "val", "test"]:
        df.loc[df["split"] == split, cols].reset_index(drop=True).to_parquet(out / f"{split}.parquet", index=False)
    summary = {"cleaning": report, **stats(df)}
    (out / "stats.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print("=== Làm sạch ===", json.dumps(report, ensure_ascii=False))
    print_stats(df)
    print(f"\nĐã lưu: {out}/train.parquet, val.parquet, test.parquet, stats.json")


if __name__ == "__main__":
    main()
