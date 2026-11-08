"""Shared evaluation helpers (accuracy, macro-F1, per-language/per-source, confusion matrix).

Every script (baseline, train, export_onnx) reports metrics through this module so that
numbers are always computed the same way and can be compared in one table.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score

LABEL_NAMES = ["entailment", "neutral", "contradiction"]
LABELS = [0, 1, 2]


def _basic(y_true: Sequence[int], y_pred: Sequence[int]) -> dict:
    y_true = np.asarray(y_true)
    y_pred = np.asarray(y_pred)
    return {
        "n": int(len(y_true)),
        "accuracy": float(accuracy_score(y_true, y_pred)) if len(y_true) else None,
        "macro_f1": float(f1_score(y_true, y_pred, labels=LABELS, average="macro", zero_division=0))
        if len(y_true)
        else None,
    }


def _grouped(y_true, y_pred, groups: Iterable[str] | None) -> dict:
    if groups is None:
        return {}
    groups = np.asarray(list(groups))
    y_true = np.asarray(y_true)
    y_pred = np.asarray(y_pred)
    return {str(g): _basic(y_true[groups == g], y_pred[groups == g]) for g in sorted(set(groups))}


def compute_metrics(
    y_true: Sequence[int],
    y_pred: Sequence[int],
    langs: Iterable[str] | None = None,
    sources: Iterable[str] | None = None,
) -> dict:
    """Return a JSON-serialisable dict of metrics.

    - overall accuracy + macro-F1
    - per_lang / per_source breakdown (accuracy + macro-F1)
    - 3x3 confusion matrix (rows = true label, cols = predicted label, order = LABEL_NAMES)
    - per-class precision/recall/F1
    """
    out = _basic(y_true, y_pred)
    out["per_lang"] = _grouped(y_true, y_pred, langs)
    out["per_source"] = _grouped(y_true, y_pred, sources)
    out["labels"] = LABEL_NAMES
    out["confusion_matrix"] = confusion_matrix(y_true, y_pred, labels=LABELS).tolist()
    out["per_class"] = {
        k: v
        for k, v in classification_report(
            y_true, y_pred, labels=LABELS, target_names=LABEL_NAMES, output_dict=True, zero_division=0
        ).items()
        if k in LABEL_NAMES
    }
    return out


def format_summary(name: str, m: dict) -> str:
    lines = [f"[{name}] n={m['n']} accuracy={m['accuracy']:.4f} macro_f1={m['macro_f1']:.4f}"]
    for lang, v in m.get("per_lang", {}).items():
        lines.append(f"    lang={lang:<4} n={v['n']:<6} acc={v['accuracy']:.4f} macro_f1={v['macro_f1']:.4f}")
    lines.append("    confusion (rows=true E/N/C, cols=pred E/N/C): " + json.dumps(m["confusion_matrix"]))
    return "\n".join(lines)


def save_json(obj: dict, path: str | Path) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
