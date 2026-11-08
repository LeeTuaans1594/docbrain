"""ML02 — Baseline: TF-IDF + Logistic Regression.

Why a baseline? It is the "ruler" that shows how much the transformer models actually add.
Features: character n-gram TF-IDF of the premise, of the hypothesis, and their element-wise
product (a cheap signal of word overlap). Char n-grams work for both Vietnamese and English
without a word segmenter.

    python ml/src/baseline.py --data-dir ml/data/fixture --out-dir ml/outputs/baseline
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import pandas as pd
import scipy.sparse as sp
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from metrics import compute_metrics, format_summary, save_json


def featurize(vec: TfidfVectorizer, df: pd.DataFrame):
    p = vec.transform(df["premise"])
    h = vec.transform(df["hypothesis"])
    return sp.hstack([p, h, p.multiply(h)]).tocsr()


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--max-features", type=int, default=200_000)
    ap.add_argument("--C", type=float, default=2.0)
    args = ap.parse_args(argv)

    d = Path(args.data_dir)
    train, val, test = (pd.read_parquet(d / f"{s}.parquet") for s in ("train", "val", "test"))
    t0 = time.time()
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), max_features=args.max_features, sublinear_tf=True)
    vec.fit(pd.concat([train["premise"], train["hypothesis"]]))
    clf = LogisticRegression(C=args.C, max_iter=2000)
    clf.fit(featurize(vec, train), train["label"])
    train_s = time.time() - t0

    result = {"model": "tfidf-char2-4+logreg", "train_seconds": round(train_s, 2), "n_train": len(train)}
    for name, df in (("val", val), ("test", test)):
        if len(df) == 0:
            continue
        t1 = time.time()
        pred = clf.predict(featurize(vec, df))
        m = compute_metrics(df["label"], pred, df["lang"], df["source"])
        m["ms_per_pair"] = round(1000 * (time.time() - t1) / len(df), 4)
        result[name] = m
        print(format_summary(f"baseline/{name}", m))
    save_json(result, Path(args.out_dir) / "metrics.json")
    print(f"Saved {Path(args.out_dir) / 'metrics.json'}")


if __name__ == "__main__":
    main()
