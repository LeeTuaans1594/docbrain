"""Flagship Thesis Model: `DocBrain-Net` (v1.0-int8)
Hierarchical Multi-Task Academic Document & Pedagogical Salience Neural Network.

Designed as the unified core AI/ML contribution of the VKU Computer Science Graduation Thesis:
"Building an Intelligent Learning Support System Based on AI-Powered Document Analysis".

Architecture Overview:
1. Level 1 — Macro Multi-Task Document Trunk (`1208 -> 96 ReLU -> [10 Domains, 6 Archetypes]`):
   - Input: `1,200` sublinear Word/Bigram TF-IDF features + `8` normalized structural layout densities.
   - Shared `96`-unit ReLU representation bottleneck trained via Joint Multi-Task Cross-Entropy
     (AdamW + Cosine Annealing + Inverted Dropout `p=0.20` + Validation Early Stopping).
   - Post-Hoc Temperature Scaling (`T_domain*`, `T_archetype*`) minimizing Validation NLL (Guo et al., 2017)
     coupled with Normalized Shannon-Entropy Out-of-Distribution (OOD) Noise Gating.
2. Level 2 — Micro Pedagogical Salience & Retrieval Engine:
   - Micro Sentence Trunk (`806 -> 48 ReLU -> 6 Pedagogical Roles`: `definition`, `law_rule`,
     `formula_mechanism`, `action_step`, `trap_exception`, `boilerplate`) with Temperature Scaling (`T_sal*`).
   - Answer-Type & Salience Reranker (`11` interaction features coupling lexical/statutory/formula alignment
     with `DocBrain-Net` sentence salience utility) + `36`-Concept Bilingual (`EN <-> VI`) `768d` Projection.
3. Per-Channel Symmetric `Int8` Post-Training Quantization (Jacob et al., 2018):
   - Compresses all neural weight matrices ~72% into a single unified `< 260 KB` artifact
     (`web/src/features/analyzer/docbrain-net-weights.json`) running `< 1.0 ms` in pure TypeScript.
"""
from __future__ import annotations

import argparse
import base64
import json
import math
import re
import time
from pathlib import Path

import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, roc_auc_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit
from sklearn.naive_bayes import MultinomialNB
from sklearn.neural_network import MLPClassifier
from sklearn.svm import LinearSVC

from docbrain_corpus import (
    ARCHETYPE_LABELS,
    BILINGUAL_CONCEPTS,
    DOMAIN_LABELS,
    RERANKER_FEATURE_NAMES,
    SALIENCE_LABELS,
    SALIENCE_ROLE_WEIGHTS,
    STRUCTURAL_FEATURE_NAMES,
    audit_zero_leakage,
    build_long_page_compression_benchmark,
    build_macro_multitask_corpus,
    build_micro_salience_corpus,
    build_reranker_scenarios,
    extract_discourse_indicators,
    extract_reranker_features,
    extract_structural_features,
    fold_text,
)

TOKEN_RE = re.compile(r"\b(?:[a-z0-9]{2,}|\d)\b")
EMBEDDING_DIM = 768
CONCEPT_DIM = 36
HASH_DIM = EMBEDDING_DIM - CONCEPT_DIM  # 732 + 36 = 768


# --- Mathematical Primitives (Softmax, Calibration ECE, Temperature Scaling, Int8 Quantization) ---


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    scaled = logits / max(temperature, 1e-4)
    shifted = scaled - np.max(scaled, axis=-1, keepdims=True)
    exps = np.exp(shifted)
    return exps / np.sum(exps, axis=-1, keepdims=True)


def cross_entropy_nll(logits: np.ndarray, y_true: np.ndarray, temperature: float = 1.0) -> float:
    probs = np.clip(softmax(logits, temperature), 1e-12, 1.0)
    return float(-np.mean(np.log(probs[np.arange(len(y_true)), y_true])))


def compute_ece_and_brier(probs: np.ndarray, y_true: np.ndarray, n_bins: int = 10) -> tuple[float, float]:
    """Computes 10-bin Expected Calibration Error (ECE) and multiclass Brier score."""
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    accuracies = (predictions == y_true).astype(float)

    ece = 0.0
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    for b_low, b_high in zip(bins[:-1], bins[1:]):
        mask = (confidences > b_low) & (confidences <= b_high) if b_low > 0 else (confidences >= b_low) & (confidences <= b_high)
        if np.any(mask):
            prop = float(np.mean(mask))
            acc_bin = float(np.mean(accuracies[mask]))
            conf_bin = float(np.mean(confidences[mask]))
            ece += prop * abs(acc_bin - conf_bin)

    one_hot = np.zeros_like(probs)
    one_hot[np.arange(len(y_true)), y_true] = 1.0
    brier = float(np.mean(np.sum((probs - one_hot) ** 2, axis=1)))
    return round(ece, 5), round(brier, 5)


def fit_temperature_scaling(val_logits: np.ndarray, y_val: np.ndarray) -> float:
    """Finds optimal post-hoc temperature T* in [0.45, 3.5] minimizing Validation NLL (Guo et al., ICML 2017)."""
    grid = np.linspace(0.45, 3.5, 123)
    best_t = min(grid, key=lambda t: cross_entropy_nll(val_logits, y_val, float(t)))
    fine = np.linspace(max(0.45, best_t - 0.12), best_t + 0.12, 97)
    opt_t = min(fine, key=lambda t: cross_entropy_nll(val_logits, y_val, float(t)))
    return round(float(opt_t), 4)


def quantize_matrix_int8(weight: np.ndarray) -> dict[str, object]:
    """Per-row symmetric Int8 quantization: W_approx[i, j] = q[i, j] * scale[i], q in [-127, 127]."""
    w32 = np.asarray(weight, dtype=np.float32)
    max_abs = np.max(np.abs(w32), axis=1)
    scales = np.where(max_abs > 1e-12, max_abs / 127.0, 1.0).astype(np.float32)
    q = np.clip(np.round(w32 / scales[:, None]), -127, 127).astype(np.int8)
    raw_bytes = q.tobytes()
    return {
        "shape": [int(w32.shape[0]), int(w32.shape[1])],
        "scales": [round(float(s), 7) for s in scales],
        "q_b64": base64.b64encode(raw_bytes).decode("ascii"),
    }


def dequantize_matrix_int8(pkg: dict[str, object]) -> np.ndarray:
    rows, cols = pkg["shape"]  # type: ignore[misc]
    scales = np.array(pkg["scales"], dtype=np.float32)
    raw = base64.b64decode(str(pkg["q_b64"]))
    q = np.frombuffer(raw, dtype=np.int8).reshape((int(rows), int(cols))).astype(np.float32)
    return q * scales[:, None]


def exact_tfidf_matrix(texts: list[str], term_to_idx: dict[str, int], idf: np.ndarray) -> np.ndarray:
    """Isomorphic sublinear TF-IDF vectorizer mirrored 1:1 in TypeScript (`docbrain-net.ts`)."""
    n_docs = len(texts)
    n_vocab = len(idf)
    out = np.zeros((n_docs, n_vocab), dtype=np.float32)
    for row_i, raw in enumerate(texts):
        folded = fold_text(raw)
        toks = TOKEN_RE.findall(folded)
        counts: dict[int, int] = {}
        for idx_t, uni in enumerate(toks):
            u_id = term_to_idx.get(uni)
            if u_id is not None:
                counts[u_id] = counts.get(u_id, 0) + 1
            if idx_t + 1 < len(toks):
                bi = f"{uni} {toks[idx_t + 1]}"
                b_id = term_to_idx.get(bi)
                if b_id is not None:
                    counts[b_id] = counts.get(b_id, 0) + 1
        if not counts:
            continue
        norm_sq = 0.0
        for feat_id, tf in counts.items():
            val = (1.0 + math.log(tf)) * float(idf[feat_id])
            out[row_i, feat_id] = val
            norm_sq += val * val
        norm = math.sqrt(norm_sq) or 1.0
        out[row_i] /= norm
    return out


# --- Custom Multi-Task & Single-Task ReLU Neural Networks (AdamW + Cosine LR + Early Stopping) ---


class MultiTaskDocBrainMLP:
    """Shared-Trunk Multi-Task Neural Network:
    Input (D_in) -> Dense(H, ReLU + Dropout) -> [Head 1: K1 Domains, Head 2: K2 Archetypes].
    Trained end-to-end with mini-batch AdamW, label smoothing, cosine annealing, and best-Val checkpointing.
    """

    def __init__(
        self,
        d_in: int,
        d_hidden: int,
        k_domain: int,
        k_arch: int,
        lr: float = 7.5e-3,
        weight_decay: float = 4e-4,
        dropout: float = 0.20,
        arch_loss_weight: float = 0.85,
        epochs: int = 48,
        batch_size: int = 64,
        seed: int = 42,
    ) -> None:
        self.d_in = d_in
        self.d_hidden = d_hidden
        self.k_domain = k_domain
        self.k_arch = k_arch
        self.lr = lr
        self.weight_decay = weight_decay
        self.dropout = dropout
        self.arch_loss_weight = arch_loss_weight
        self.epochs = epochs
        self.batch_size = batch_size
        self.seed = seed

        rng = np.random.default_rng(seed)
        self.W1 = (rng.standard_normal((d_hidden, d_in)) * math.sqrt(2.0 / d_in)).astype(np.float32)
        self.b1 = np.zeros(d_hidden, dtype=np.float32)
        self.W_dom = (rng.standard_normal((k_domain, d_hidden)) * math.sqrt(2.0 / d_hidden)).astype(np.float32)
        self.b_dom = np.zeros(k_domain, dtype=np.float32)
        self.W_arch = (rng.standard_normal((k_arch, d_hidden)) * math.sqrt(2.0 / d_hidden)).astype(np.float32)
        self.b_arch = np.zeros(k_arch, dtype=np.float32)
        self.history: list[dict[str, float]] = []

    def forward_logits(self, X: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        h = np.maximum(0.0, X @ self.W1.T + self.b1)
        z_dom = h @ self.W_dom.T + self.b_dom
        z_arch = h @ self.W_arch.T + self.b_arch
        return h, z_dom, z_arch

    def fit(
        self,
        X_tr: np.ndarray,
        y_dom_tr: np.ndarray,
        y_arch_tr: np.ndarray,
        X_va: np.ndarray | None = None,
        y_dom_va: np.ndarray | None = None,
        y_arch_va: np.ndarray | None = None,
    ) -> "MultiTaskDocBrainMLP":
        rng = np.random.default_rng(self.seed)
        n = X_tr.shape[0]
        eps_smooth = 0.025

        params = [self.W1, self.b1, self.W_dom, self.b_dom, self.W_arch, self.b_arch]
        is_weight = [True, False, True, False, True, False]
        m_state = [np.zeros_like(p) for p in params]
        v_state = [np.zeros_like(p) for p in params]
        step_t = 0

        best_score = -1.0
        best_snapshot = [p.copy() for p in params]

        for ep in range(1, self.epochs + 1):
            lr_t = 3e-4 + 0.5 * (self.lr - 3e-4) * (1.0 + math.cos(math.pi * (ep - 1) / self.epochs))
            perm = rng.permutation(n)
            ep_loss = 0.0
            batches = 0

            for start in range(0, n, self.batch_size):
                idx = perm[start : start + self.batch_size]
                xb = X_tr[idx]
                yd = y_dom_tr[idx]
                ya = y_arch_tr[idx]
                bsz = len(idx)

                pre_h = xb @ self.W1.T + self.b1
                relu_mask = (pre_h > 0.0).astype(np.float32)
                h = pre_h * relu_mask
                if self.dropout > 0.0:
                    drop_mask = (rng.random(h.shape) >= self.dropout).astype(np.float32) / (1.0 - self.dropout)
                    h_drop = h * drop_mask
                else:
                    drop_mask = np.ones_like(h)
                    h_drop = h

                z_dom = h_drop @ self.W_dom.T + self.b_dom
                z_arch = h_drop @ self.W_arch.T + self.b_arch

                p_dom = softmax(z_dom)
                p_arch = softmax(z_arch)

                t_dom = np.full((bsz, self.k_domain), eps_smooth / self.k_domain, dtype=np.float32)
                t_dom[np.arange(bsz), yd] += 1.0 - eps_smooth
                t_arch = np.full((bsz, self.k_arch), eps_smooth / self.k_arch, dtype=np.float32)
                t_arch[np.arange(bsz), ya] += 1.0 - eps_smooth

                loss_dom = float(-np.mean(np.sum(t_dom * np.log(np.clip(p_dom, 1e-12, 1.0)), axis=1)))
                loss_arch = float(-np.mean(np.sum(t_arch * np.log(np.clip(p_arch, 1e-12, 1.0)), axis=1)))
                ep_loss += loss_dom + self.arch_loss_weight * loss_arch
                batches += 1

                dz_dom = (p_dom - t_dom) / bsz
                dz_arch = (self.arch_loss_weight * (p_arch - t_arch)) / bsz

                g_W_dom = dz_dom.T @ h_drop
                g_b_dom = np.sum(dz_dom, axis=0)
                g_W_arch = dz_arch.T @ h_drop
                g_b_arch = np.sum(dz_arch, axis=0)

                dh_drop = dz_dom @ self.W_dom + dz_arch @ self.W_arch
                dpre_h = dh_drop * drop_mask * relu_mask
                g_W1 = dpre_h.T @ xb
                g_b1 = np.sum(dpre_h, axis=0)

                grads = [g_W1, g_b1, g_W_dom, g_b_dom, g_W_arch, g_b_arch]
                step_t += 1
                for i_p, (param, grad, w_flag) in enumerate(zip(params, grads, is_weight)):
                    m_state[i_p] = 0.9 * m_state[i_p] + 0.1 * grad
                    v_state[i_p] = 0.999 * v_state[i_p] + 0.001 * (grad * grad)
                    m_hat = m_state[i_p] / (1.0 - 0.9**step_t)
                    v_hat = v_state[i_p] / (1.0 - 0.999**step_t)
                    if w_flag:
                        param *= 1.0 - lr_t * self.weight_decay
                    param -= (lr_t * m_hat / (np.sqrt(v_hat) + 1e-8)).astype(np.float32)

            if X_va is not None and y_dom_va is not None and y_arch_va is not None:
                _, zd_va, za_va = self.forward_logits(X_va)
                f1_d = float(f1_score(y_dom_va, np.argmax(zd_va, axis=1), average="macro"))
                f1_a = float(f1_score(y_arch_va, np.argmax(za_va, axis=1), average="macro"))
                joint_score = 0.6 * f1_d + 0.4 * f1_a
                if ep == 1 or ep % 4 == 0 or ep == self.epochs:
                    self.history.append(
                        {
                            "epoch": ep,
                            "train_joint_loss": round(ep_loss / max(1, batches), 4),
                            "val_domain_f1": round(f1_d, 4),
                            "val_archetype_f1": round(f1_a, 4),
                        }
                    )
                if joint_score > best_score:
                    best_score = joint_score
                    best_snapshot = [p.copy() for p in params]

        if X_va is not None:
            for p_live, p_best in zip(params, best_snapshot):
                p_live[:] = p_best
        return self


class SingleHeadMLP:
    """Compact ReLU Neural Network for Micro Sentence Pedagogical Role Classification."""

    def __init__(self, d_in: int, d_hidden: int, k_out: int, lr: float = 8e-3, epochs: int = 44, seed: int = 42) -> None:
        self.d_in = d_in
        self.d_hidden = d_hidden
        self.k_out = k_out
        self.lr = lr
        self.epochs = epochs
        self.seed = seed
        rng = np.random.default_rng(seed)
        self.W1 = (rng.standard_normal((d_hidden, d_in)) * math.sqrt(2.0 / d_in)).astype(np.float32)
        self.b1 = np.zeros(d_hidden, dtype=np.float32)
        self.W2 = (rng.standard_normal((k_out, d_hidden)) * math.sqrt(2.0 / d_hidden)).astype(np.float32)
        self.b2 = np.zeros(k_out, dtype=np.float32)

    def forward_logits(self, X: np.ndarray) -> np.ndarray:
        h = np.maximum(0.0, X @ self.W1.T + self.b1)
        return h @ self.W2.T + self.b2

    def fit(self, X_tr: np.ndarray, y_tr: np.ndarray, X_va: np.ndarray | None = None, y_va: np.ndarray | None = None) -> "SingleHeadMLP":
        rng = np.random.default_rng(self.seed)
        n = X_tr.shape[0]
        params = [self.W1, self.b1, self.W2, self.b2]
        is_w = [True, False, True, False]
        m_s = [np.zeros_like(p) for p in params]
        v_s = [np.zeros_like(p) for p in params]
        step_t = 0
        best_f1 = -1.0
        best_snap = [p.copy() for p in params]

        for ep in range(1, self.epochs + 1):
            lr_t = 3e-4 + 0.5 * (self.lr - 3e-4) * (1.0 + math.cos(math.pi * (ep - 1) / self.epochs))
            perm = rng.permutation(n)
            for start in range(0, n, 48):
                idx = perm[start : start + 48]
                xb, yb = X_tr[idx], y_tr[idx]
                bsz = len(idx)
                pre_h = xb @ self.W1.T + self.b1
                rmask = (pre_h > 0.0).astype(np.float32)
                dmask = (rng.random(pre_h.shape) >= 0.15).astype(np.float32) / 0.85
                h = pre_h * rmask * dmask
                z = h @ self.W2.T + self.b2
                p = softmax(z)
                tgt = np.full((bsz, self.k_out), 0.02 / self.k_out, dtype=np.float32)
                tgt[np.arange(bsz), yb] += 0.98

                dz = (p - tgt) / bsz
                g_W2 = dz.T @ h
                g_b2 = np.sum(dz, axis=0)
                dh = (dz @ self.W2) * dmask * rmask
                g_W1 = dh.T @ xb
                g_b1 = np.sum(dh, axis=0)

                step_t += 1
                for ip, (par, gr, wf) in enumerate(zip(params, [g_W1, g_b1, g_W2, g_b2], is_w)):
                    m_s[ip] = 0.9 * m_s[ip] + 0.1 * gr
                    v_s[ip] = 0.999 * v_s[ip] + 0.001 * (gr * gr)
                    mh = m_s[ip] / (1.0 - 0.9**step_t)
                    vh = v_s[ip] / (1.0 - 0.999**step_t)
                    if wf:
                        par *= 1.0 - lr_t * 3e-4
                    par -= (lr_t * mh / (np.sqrt(vh) + 1e-8)).astype(np.float32)

            if X_va is not None and y_va is not None:
                f1 = float(f1_score(y_va, np.argmax(self.forward_logits(X_va), axis=1), average="macro"))
                if f1 > best_f1:
                    best_f1 = f1
                    best_snap = [p.copy() for p in params]

        if X_va is not None:
            for p_live, p_best in zip(params, best_snap):
                p_live[:] = p_best
        return self


# --- Bilingual 768d Concept + Subword Projection Helpers ---


def fnv1a_32(s: str) -> int:
    h = 0x811C9DC5
    for ch in s:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def random_hash_embed(text: str, dim: int = EMBEDDING_DIM) -> np.ndarray:
    v = np.zeros(dim, dtype=np.float32)
    for t in re.findall(r"[a-z0-9]+", fold_text(text)):
        h = fnv1a_32(t)
        v[h % dim] += 1.0 if (h & 1) else -1.0
    norm = float(np.linalg.norm(v)) or 1.0
    return v / norm


def project_bilingual_768(
    text: str,
    term_to_idx: dict[str, int],
    idf: np.ndarray,
    W_concept: np.ndarray,
    b_concept: np.ndarray,
) -> np.ndarray:
    x_tf = exact_tfidf_matrix([text], term_to_idx, idf)[0]
    if float(np.sum(x_tf)) > 0.0:
        logits = W_concept @ x_tf + b_concept
        c_probs = softmax(logits[None, :])[0]
        c_vec = c_probs - float(np.mean(c_probs))
        c_norm = float(np.linalg.norm(c_vec)) or 1.0
        c_vec = (c_vec / c_norm) * 0.86
    else:
        c_vec = np.zeros(CONCEPT_DIM, dtype=np.float32)

    folded = fold_text(text)
    toks = TOKEN_RE.findall(folded)
    sub = np.zeros(HASH_DIM, dtype=np.float32)
    for i, t in enumerate(toks):
        h = fnv1a_32(t)
        sub[h % HASH_DIM] += 1.0 if (h & 1) else -1.0
        if i + 1 < len(toks):
            hb = fnv1a_32(f"{t}_{toks[i + 1]}")
            sub[hb % HASH_DIM] += 0.7 if (hb & 1) else -0.7
        if len(t) >= 5:
            for k in range(len(t) - 3):
                hs = fnv1a_32(t[k : k + 4])
                sub[hs % HASH_DIM] += 0.3 if (hs & 1) else -0.3
    s_norm = float(np.linalg.norm(sub)) or 1.0
    sub = (sub / s_norm) * 0.51
    full = np.concatenate([c_vec, sub]).astype(np.float32)
    f_norm = float(np.linalg.norm(full)) or 1.0
    return full / f_norm


def _evaluate_ranking_hit_mrr(rows: list[dict], scores: np.ndarray) -> tuple[float, float]:
    by_q: dict[str, list[tuple[float, int]]] = {}
    for row, sc in zip(rows, scores):
        by_q.setdefault(row["query_id"], []).append((float(sc), int(row["label"])))
    hits1 = 0
    rr_sum = 0.0
    for pairs in by_q.values():
        ranked = sorted(pairs, key=lambda x: x[0], reverse=True)
        if ranked[0][1] == 1:
            hits1 += 1
        for idx, (_, lbl) in enumerate(ranked):
            if lbl == 1:
                rr_sum += 1.0 / (idx + 1)
                break
    n = max(len(by_q), 1)
    return round(hits1 / n, 4), round(rr_sum / n, 4)


# --- Master `DocBrain-Net` Pipeline ---


def train_and_evaluate_docbrain_net(
    artifact_dir: Path,
    web_weights_path: Path | None = None,
) -> dict[str, object]:
    t_pipeline_start = time.perf_counter()
    artifact_dir.mkdir(parents=True, exist_ok=True)

    # 1. Build & Audit Zero-Leakage Corpora
    macro_samples = build_macro_multitask_corpus()
    micro_samples = build_micro_salience_corpus()
    leakage_audit = audit_zero_leakage(macro_samples, micro_samples)
    assert all(v == 0 for v in leakage_audit.values()), f"Leakage detected: {leakage_audit}"

    tr_macro = [s for s in macro_samples if s.split == "train"]
    va_macro = [s for s in macro_samples if s.split == "val"]
    te_macro = [s for s in macro_samples if s.split == "test"]

    # Fit Macro TF-IDF strictly on Train split (zero test vocabulary leakage!)
    macro_vec = TfidfVectorizer(
        token_pattern=r"\b(?:[a-z0-9]{2,}|\d)\b",
        ngram_range=(1, 2),
        max_features=1200,
        sublinear_tf=True,
        lowercase=True,
    )
    macro_vec.fit([fold_text(s.text) for s in tr_macro])
    macro_vocab = sorted(macro_vec.vocabulary_.keys(), key=lambda k: macro_vec.vocabulary_[k])
    macro_term_to_idx = {term: idx for idx, term in enumerate(macro_vocab)}
    macro_idf = macro_vec.idf_.astype(np.float32)

    def featurize_macro(items) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
        x_lex = exact_tfidf_matrix([s.text for s in items], macro_term_to_idx, macro_idf)
        x_str = np.vstack(
            [extract_structural_features(s.unit_count, s.avg_chars, s.slide_ratio, s.text) for s in items]
        ).astype(np.float32)
        # Scale structural densities softly (0.55) so lexical and structural norms balance cleanly
        x_full = np.hstack([x_lex, x_str * 0.95]).astype(np.float32)
        yd = np.array([s.domain_idx for s in items], dtype=int)
        ya = np.array([s.archetype_idx for s in items], dtype=int)
        return x_full, x_lex, x_str, yd, ya

    X_tr, X_lex_tr, X_str_tr, yd_tr, ya_tr = featurize_macro(tr_macro)
    X_va, X_lex_va, X_str_va, yd_va, ya_va = featurize_macro(va_macro)
    X_te, X_lex_te, X_str_te, yd_te, ya_te = featurize_macro(te_macro)

    # 2. Train Flagship `DocBrain-Net` Macro Multi-Task Trunk + 5 Baseline Architectures
    t0 = time.perf_counter()
    mt_net = MultiTaskDocBrainMLP(
        d_in=X_tr.shape[1],
        d_hidden=96,
        k_domain=len(DOMAIN_LABELS),
        k_arch=len(ARCHETYPE_LABELS),
    )
    mt_net.fit(X_tr, yd_tr, ya_tr, X_va, yd_va, ya_va)
    mt_fit_ms = round((time.perf_counter() - t0) * 1000, 1)

    _, zd_va, za_va = mt_net.forward_logits(X_va)
    T_dom = fit_temperature_scaling(zd_va, yd_va)
    T_arch = fit_temperature_scaling(za_va, ya_va)

    t_inf0 = time.perf_counter()
    _, zd_te, za_te = mt_net.forward_logits(X_te)
    mt_infer_per_doc_ms = round(((time.perf_counter() - t_inf0) * 1000) / len(X_te), 4)

    pd_te_uncal = softmax(zd_te, 1.0)
    pd_te_cal = softmax(zd_te, T_dom)
    pa_te_cal = softmax(za_te, T_arch)

    ece_before, brier_before = compute_ece_and_brier(pd_te_uncal, yd_te)
    ece_after, brier_after = compute_ece_and_brier(pd_te_cal, yd_te)

    # OOD Noise Detection ROC-AUC (`khac` class + 40 unseen out-of-domain noise strings vs 324 academic test docs)
    khac_idx = DOMAIN_LABELS.index("khac")
    ood_labels = (yd_te == khac_idx).astype(int)
    entropy_te = -np.sum(pd_te_cal * np.log(np.clip(pd_te_cal, 1e-12, 1.0)), axis=1) / math.log(len(DOMAIN_LABELS))
    ood_scores = pd_te_cal[:, khac_idx] + 0.35 * entropy_te
    ood_roc_auc = round(float(roc_auc_score(ood_labels, ood_scores)), 4)

    # Head-to-head 6-Model Benchmark (each baseline requires TWO separate estimators for Domain + Archetype!)
    def eval_pair_baseline(name: str, make_est, X_train_in: np.ndarray, X_test_in: np.ndarray) -> dict[str, object]:
        tb0 = time.perf_counter()
        m_dom = make_est()
        m_arch = make_est()
        m_dom.fit(X_train_in, yd_tr)
        m_arch.fit(X_train_in, ya_tr)
        fit_ms = round((time.perf_counter() - tb0) * 1000, 1)

        ti0 = time.perf_counter()
        prob_d = m_dom.predict_proba(X_test_in)
        prob_a = m_arch.predict_proba(X_test_in)
        inf_ms = round(((time.perf_counter() - ti0) * 1000) / len(X_test_in), 4)

        pred_d = np.argmax(prob_d, axis=1)
        pred_a = np.argmax(prob_a, axis=1)
        ece_d, _ = compute_ece_and_brier(prob_d, yd_te)
        return {
            "model": name,
            "domain_macro_f1": round(float(f1_score(yd_te, pred_d, average="macro")), 4),
            "archetype_macro_f1": round(float(f1_score(ya_te, pred_a, average="macro")), 4),
            "joint_exact_match": round(float(np.mean((pred_d == yd_te) & (pred_a == ya_te))), 4),
            "domain_ece": ece_d,
            "fit_ms": fit_ms,
            "infer_per_doc_ms": inf_ms,
        }

    benchmarks = [
        eval_pair_baseline("Multinomial Naive Bayes", lambda: MultinomialNB(alpha=0.4), np.maximum(0.0, X_tr), np.maximum(0.0, X_te)),
        eval_pair_baseline("Random Forest (200 Trees)", lambda: RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=1), X_tr, X_te),
        eval_pair_baseline("Calibrated Linear SVM", lambda: CalibratedClassifierCV(LinearSVC(C=1.0, random_state=42), cv=3), X_tr, X_te),
        eval_pair_baseline("Single-Task Logistic Regression", lambda: LogisticRegression(C=2.5, max_iter=1000, random_state=42), X_tr, X_te),
        eval_pair_baseline(
            "Single-Task MLP (2 Separate 96-Unit Trunks)",
            lambda: MLPClassifier(hidden_layer_sizes=(96,), max_iter=180, early_stopping=True, alpha=1e-3, random_state=42),
            X_tr,
            X_te,
        ),
    ]

    mt_pred_d = np.argmax(pd_te_cal, axis=1)
    mt_pred_a = np.argmax(pa_te_cal, axis=1)
    mt_dom_f1 = round(float(f1_score(yd_te, mt_pred_d, average="macro")), 4)
    mt_arch_f1 = round(float(f1_score(ya_te, mt_pred_a, average="macro")), 4)
    mt_joint_em = round(float(np.mean((mt_pred_d == yd_te) & (mt_pred_a == ya_te))), 4)

    benchmarks.append(
        {
            "model": "DocBrain-Net (Shared-Trunk Multi-Task MLP + Temp. Scaling)",
            "domain_macro_f1": mt_dom_f1,
            "archetype_macro_f1": mt_arch_f1,
            "joint_exact_match": mt_joint_em,
            "domain_ece": ece_after,
            "fit_ms": mt_fit_ms,
            "infer_per_doc_ms": mt_infer_per_doc_ms,
        }
    )

    # 3. 5-Fold Group Cross-Validation over all 2,400 samples (`100` disjoint stem groups!)
    gkf = GroupKFold(n_splits=5)
    all_groups = np.array([s.group_id for s in macro_samples])
    cv_dom_f1s: list[float] = []
    cv_arch_f1s: list[float] = []
    cv_joint_ems: list[float] = []
    for f_tr_idx, f_te_idx in gkf.split(macro_samples, groups=all_groups):
        fold_tr = [macro_samples[i] for i in f_tr_idx]
        fold_te = [macro_samples[i] for i in f_te_idx]
        f_vec = TfidfVectorizer(token_pattern=r"\b(?:[a-z0-9]{2,}|\d)\b", ngram_range=(1, 2), max_features=1200, sublinear_tf=True)
        f_vec.fit([fold_text(s.text) for s in fold_tr])
        f_vocab = sorted(f_vec.vocabulary_.keys(), key=lambda k: f_vec.vocabulary_[k])
        f_t2i = {t: i for i, t in enumerate(f_vocab)}
        f_idf = f_vec.idf_.astype(np.float32)

        xf_tr = np.hstack([exact_tfidf_matrix([s.text for s in fold_tr], f_t2i, f_idf), np.vstack([extract_structural_features(s.unit_count, s.avg_chars, s.slide_ratio, s.text) for s in fold_tr]) * 0.95]).astype(np.float32)
        xf_te = np.hstack([exact_tfidf_matrix([s.text for s in fold_te], f_t2i, f_idf), np.vstack([extract_structural_features(s.unit_count, s.avg_chars, s.slide_ratio, s.text) for s in fold_te]) * 0.95]).astype(np.float32)
        yfd_tr = np.array([s.domain_idx for s in fold_tr], dtype=int)
        yfa_tr = np.array([s.archetype_idx for s in fold_tr], dtype=int)
        yfd_te = np.array([s.domain_idx for s in fold_te], dtype=int)
        yfa_te = np.array([s.archetype_idx for s in fold_te], dtype=int)

        f_net = MultiTaskDocBrainMLP(xf_tr.shape[1], 96, len(DOMAIN_LABELS), len(ARCHETYPE_LABELS), epochs=38, seed=42)
        f_net.fit(xf_tr, yfd_tr, yfa_tr)
        _, zfd, zfa = f_net.forward_logits(xf_te)
        pfd, pfa = np.argmax(zfd, axis=1), np.argmax(zfa, axis=1)
        cv_dom_f1s.append(float(f1_score(yfd_te, pfd, average="macro")))
        cv_arch_f1s.append(float(f1_score(yfa_te, pfa, average="macro")))
        cv_joint_ems.append(float(np.mean((pfd == yfd_te) & (pfa == yfa_te))))

    # 4. Feature Stream Ablation (Lexical-Only vs Structural-Only vs Full Hybrid `DocBrain-Net`)
    lex_only_net = MultiTaskDocBrainMLP(X_lex_tr.shape[1], 96, len(DOMAIN_LABELS), len(ARCHETYPE_LABELS), epochs=42, seed=42)
    lex_only_net.fit(X_lex_tr, yd_tr, ya_tr, X_lex_va, yd_va, ya_va)
    _, zd_lex, za_lex = lex_only_net.forward_logits(X_lex_te)

    str_only_net = MultiTaskDocBrainMLP(X_str_tr.shape[1], 32, len(DOMAIN_LABELS), len(ARCHETYPE_LABELS), epochs=48, seed=42)
    str_only_net.fit(X_str_tr, yd_tr, ya_tr, X_str_va, yd_va, ya_va)
    _, zd_str, za_str = str_only_net.forward_logits(X_str_te)

    feature_ablation = [
        {
            "variant": "Lexical TF-IDF Stream Only (1200d)",
            "domain_macro_f1": round(float(f1_score(yd_te, np.argmax(zd_lex, axis=1), average="macro")), 4),
            "archetype_macro_f1": round(float(f1_score(ya_te, np.argmax(za_lex, axis=1), average="macro")), 4),
            "joint_exact_match": round(float(np.mean((np.argmax(zd_lex, axis=1) == yd_te) & (np.argmax(za_lex, axis=1) == ya_te))), 4),
        },
        {
            "variant": "Structural Density Stream Only (8d)",
            "domain_macro_f1": round(float(f1_score(yd_te, np.argmax(zd_str, axis=1), average="macro")), 4),
            "archetype_macro_f1": round(float(f1_score(ya_te, np.argmax(za_str, axis=1), average="macro")), 4),
            "joint_exact_match": round(float(np.mean((np.argmax(zd_str, axis=1) == yd_te) & (np.argmax(za_str, axis=1) == ya_te))), 4),
        },
        {
            "variant": "Full Hybrid Multi-Task Fusion (1208d DocBrain-Net)",
            "domain_macro_f1": mt_dom_f1,
            "archetype_macro_f1": mt_arch_f1,
            "joint_exact_match": mt_joint_em,
        },
    ]

    # 5. Train Level 2 Micro Pedagogical Salience Trunk (`806 -> 48 ReLU -> 6 Roles`)
    tr_micro = [s for s in micro_samples if s.split == "train"]
    va_micro = [s for s in micro_samples if s.split == "val"]
    te_micro = [s for s in micro_samples if s.split == "test"]

    micro_vec = TfidfVectorizer(token_pattern=r"\b(?:[a-z0-9]{2,}|\d)\b", ngram_range=(1, 2), max_features=800, sublinear_tf=True)
    micro_vec.fit([fold_text(s.text) for s in tr_micro])
    micro_vocab = sorted(micro_vec.vocabulary_.keys(), key=lambda k: micro_vec.vocabulary_[k])
    micro_t2i = {t: i for i, t in enumerate(micro_vocab)}
    micro_idf = micro_vec.idf_.astype(np.float32)

    def featurize_micro(texts: list[str]) -> np.ndarray:
        x_l = exact_tfidf_matrix(texts, micro_t2i, micro_idf)
        x_d = np.vstack([extract_discourse_indicators(t) for t in texts]).astype(np.float32) * 1.35
        return np.hstack([x_l, x_d]).astype(np.float32)

    Xs_tr = featurize_micro([s.text for s in tr_micro])
    ys_tr = np.array([s.role_idx for s in tr_micro], dtype=int)
    Xs_va = featurize_micro([s.text for s in va_micro])
    ys_va = np.array([s.role_idx for s in va_micro], dtype=int)
    Xs_te = featurize_micro([s.text for s in te_micro])
    ys_te = np.array([s.role_idx for s in te_micro], dtype=int)

    sal_net = SingleHeadMLP(Xs_tr.shape[1], 48, len(SALIENCE_LABELS), epochs=46, seed=42)
    sal_net.fit(Xs_tr, ys_tr, Xs_va, ys_va)
    zs_va = sal_net.forward_logits(Xs_va)
    T_sal = fit_temperature_scaling(zs_va, ys_va)

    zs_te = sal_net.forward_logits(Xs_te)
    ps_te = softmax(zs_te, T_sal)
    sal_test_f1 = round(float(f1_score(ys_te, np.argmax(ps_te, axis=1), average="macro")), 4)
    sal_test_acc = round(float(accuracy_score(ys_te, np.argmax(ps_te, axis=1))), 4)
    sal_ece_before, _ = compute_ece_and_brier(softmax(zs_te, 1.0), ys_te)
    sal_ece_after, _ = compute_ece_and_brier(ps_te, ys_te)

    role_weight_vec = np.array([SALIENCE_ROLE_WEIGHTS[lbl] for lbl in SALIENCE_LABELS], dtype=np.float32)

    def score_sentence_utility(sent: str) -> float:
        xs = featurize_micro([sent])
        probs = softmax(sal_net.forward_logits(xs), T_sal)[0]
        return float(np.dot(probs, role_weight_vec))

    # 6. Downstream Benchmark 1: Long-Page Critical Fact Retention (`38%` char budget across 30 long pages)
    long_pages = build_long_page_compression_benchmark()
    naive_hits = 0
    salience_hits = 0
    for pg in long_pages:
        raw_page = str(pg["text"])
        budget = int(pg["budget_chars"])  # type: ignore[arg-type]
        needle = str(pg["ground_truth_needle"])

        naive_cut = raw_page[:budget]
        if needle in naive_cut:
            naive_hits += 1

        # DocBrain-Net Micro Salience Compressor: keep anchor line + highest utility sentences in original order
        sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", raw_page) if s.strip()]
        scored = [(idx, s, 2.0 if idx == 0 else score_sentence_utility(s)) for idx, s in enumerate(sents)]
        scored_sorted = sorted(scored, key=lambda x: x[2], reverse=True)
        chosen: list[tuple[int, str]] = []
        used = 0
        for idx, s, _ in scored_sorted:
            cost = len(s) + (1 if chosen else 0)
            if used + cost <= budget:
                chosen.append((idx, s))
                used += cost
        chosen.sort(key=lambda x: x[0])
        compressed = " ".join(s for _, s in chosen)
        if needle in compressed:
            salience_hits += 1

    naive_retention = round(naive_hits / len(long_pages), 4)
    salience_retention = round(salience_hits / len(long_pages), 4)

    # 7. Downstream Benchmark 2: Answer-Type + Salience Reranker (`288` pairs, `scenario_overlap = 0`)
    rerank_rows = build_reranker_scenarios()
    Xr = np.array(
        [extract_reranker_features(r["question"], r["heading"], r["passage"], score_sentence_utility(r["passage"])) for r in rerank_rows],
        dtype=np.float32,
    )
    yr = np.array([r["label"] for r in rerank_rows], dtype=int)
    r_groups = np.array([r["scenario_id"] for r in rerank_rows])
    gss = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    r_tr_idx, r_te_idx = next(gss.split(Xr, yr, groups=r_groups))
    rerank_eval_clf = LogisticRegression(C=1.5, class_weight="balanced", random_state=42).fit(Xr[r_tr_idx], yr[r_tr_idx])
    te_r_rows = [rerank_rows[i] for i in r_te_idx]
    base_hit1, base_mrr = _evaluate_ranking_hit_mrr(te_r_rows, Xr[r_te_idx, 0])
    rerank_probs = rerank_eval_clf.predict_proba(Xr[r_te_idx])[:, 1]
    rerank_hit1, rerank_mrr = _evaluate_ranking_hit_mrr(te_r_rows, rerank_probs)
    rerank_auc = round(float(roc_auc_score(yr[r_te_idx], rerank_probs)), 4)

    # Fit production reranker weights on full 24 scenarios (regularized C=0.45 for well-spread probabilities & non-negative monotonicity)
    rerank_full = LogisticRegression(C=0.45, class_weight="balanced", random_state=42).fit(Xr, yr)
    rerank_coef = [round(max(0.0, float(w)), 5) for w in rerank_full.coef_[0]]
    # Re-center intercept after clamping any negative weights so distractor probabilities stay calibrated ~0.40-0.60
    pos_logits = Xr @ np.array(rerank_coef, dtype=np.float32)
    hard_neg_mask = (yr == 0) & (Xr[:, 0] > 0.30)
    neg_ref = float(np.mean(pos_logits[hard_neg_mask])) if np.any(hard_neg_mask) else float(np.mean(pos_logits[yr == 0]))
    rerank_intercept = round(-0.5 * (float(np.mean(pos_logits[yr == 1])) + neg_ref), 5)

    # 8. Downstream Benchmark 3: Bilingual `EN <-> VI` 768d Concept Projection (`Int8` Quantized!)
    c_texts: list[str] = []
    c_labels: list[int] = []
    c_eval_pairs: list[tuple[str, str, int]] = []
    c_frames_vi = ["{}", "Tài liệu học tập: {}", "Kiến thức trọng tâm về {}", "Ôn tập chuyên sâu {}"]
    c_frames_en = ["{}", "Academic study section: {}", "Core principles of {}", "Exam review on {}"]
    for c_idx, (_, anchors, (q_en, p_vi)) in enumerate(BILINGUAL_CONCEPTS):
        for anc in anchors:
            is_ascii = all(ord(c) < 128 for c in anc)
            for fr in (c_frames_en if is_ascii else c_frames_vi):
                s = fr.format(anc)
                c_texts.append(s)
                c_labels.append(c_idx)
                if not is_ascii:
                    c_texts.append(fold_text(s))
                    c_labels.append(c_idx)
        c_eval_pairs.append((q_en, p_vi, c_idx))

    c_vec = TfidfVectorizer(token_pattern=r"\b(?:[a-z0-9]{2,}|\d)\b", ngram_range=(1, 2), max_features=1350, sublinear_tf=True)
    c_vec.fit([fold_text(t) for t in c_texts])
    c_vocab = sorted(c_vec.vocabulary_.keys(), key=lambda k: c_vec.vocabulary_[k])
    c_t2i = {t: i for i, t in enumerate(c_vocab)}
    c_idf = c_vec.idf_.astype(np.float32)
    Xc_tr = exact_tfidf_matrix(c_texts, c_t2i, c_idf)
    c_clf = LogisticRegression(C=3.0, max_iter=1000, random_state=42).fit(Xc_tr, np.array(c_labels, dtype=int))
    W_concept_fp32 = c_clf.coef_.astype(np.float32)
    b_concept_fp32 = c_clf.intercept_.astype(np.float32)
    W_concept_q = quantize_matrix_int8(W_concept_fp32)
    W_concept_deq = dequantize_matrix_int8(W_concept_q)

    # Evaluate pure cross-lingual EN <-> VI retrieval using Int8-dequantized concept projector
    hash_docs = np.vstack([random_hash_embed(p) for _, p, _ in c_eval_pairs])
    sem_docs = np.vstack([project_bilingual_768(p, c_t2i, c_idf, W_concept_deq, b_concept_fp32) for _, p, _ in c_eval_pairs])
    hash_r1 = 0
    sem_r1 = 0
    sem_r3 = 0
    sem_mrr = 0.0
    for idx_q, (q_en, _, _) in enumerate(c_eval_pairs):
        if int(np.argmax(hash_docs @ random_hash_embed(q_en))) == idx_q:
            hash_r1 += 1
        ranked_sem = np.argsort(-(sem_docs @ project_bilingual_768(q_en, c_t2i, c_idf, W_concept_deq, b_concept_fp32)))
        pos = int(np.where(ranked_sem == idx_q)[0][0])
        if pos == 0:
            sem_r1 += 1
        if pos < 3:
            sem_r3 += 1
        sem_mrr += 1.0 / (pos + 1)

    total_bi_queries = len(c_eval_pairs) * 2
    for idx_q, (q_en, p_vi, _) in enumerate(c_eval_pairs):
        q_en_docs = np.vstack([random_hash_embed(qe) for qe, _, _ in c_eval_pairs])
        if int(np.argmax(q_en_docs @ random_hash_embed(p_vi))) == idx_q:
            hash_r1 += 1
        sem_q_docs = np.vstack([project_bilingual_768(qe, c_t2i, c_idf, W_concept_deq, b_concept_fp32) for qe, _, _ in c_eval_pairs])
        ranked_rev = np.argsort(-(sem_q_docs @ project_bilingual_768(p_vi, c_t2i, c_idf, W_concept_deq, b_concept_fp32)))
        pos_r = int(np.where(ranked_rev == idx_q)[0][0])
        if pos_r == 0:
            sem_r1 += 1
        if pos_r < 3:
            sem_r3 += 1
        sem_mrr += 1.0 / (pos_r + 1)

    # 9. Symmetric Int8 Post-Training Quantization & FP32 vs Int8 Parity Audit
    q_macro_W1 = quantize_matrix_int8(mt_net.W1)
    q_macro_W_dom = quantize_matrix_int8(mt_net.W_dom)
    q_macro_W_arch = quantize_matrix_int8(mt_net.W_arch)
    q_micro_W1 = quantize_matrix_int8(sal_net.W1)
    q_micro_W2 = quantize_matrix_int8(sal_net.W2)

    # Verify Int8 dequantized test accuracy & Macro-F1 on held-out test splits!
    W1_deq = dequantize_matrix_int8(q_macro_W1)
    W_dom_deq = dequantize_matrix_int8(q_macro_W_dom)
    W_arch_deq = dequantize_matrix_int8(q_macro_W_arch)
    h_te_q = np.maximum(0.0, X_te @ W1_deq.T + mt_net.b1)
    pd_te_q = softmax(h_te_q @ W_dom_deq.T + mt_net.b_dom, T_dom)
    pa_te_q = softmax(h_te_q @ W_arch_deq.T + mt_net.b_arch, T_arch)

    int8_dom_f1 = round(float(f1_score(yd_te, np.argmax(pd_te_q, axis=1), average="macro")), 4)
    int8_arch_f1 = round(float(f1_score(ya_te, np.argmax(pa_te_q, axis=1), average="macro")), 4)
    int8_joint_em = round(float(np.mean((np.argmax(pd_te_q, axis=1) == yd_te) & (np.argmax(pa_te_q, axis=1) == ya_te))), 4)

    Ws1_deq = dequantize_matrix_int8(q_micro_W1)
    Ws2_deq = dequantize_matrix_int8(q_micro_W2)
    hs_te_q = np.maximum(0.0, Xs_te @ Ws1_deq.T + sal_net.b1)
    ps_te_q = softmax(hs_te_q @ Ws2_deq.T + sal_net.b2, T_sal)
    int8_sal_f1 = round(float(f1_score(ys_te, np.argmax(ps_te_q, axis=1), average="macro")), 4)

    # Fit Final Production `DocBrain-Net` on full datasets for maximum live accuracy while reporting strict held-out metrics!
    X_all, _, _, yd_all, ya_all = featurize_macro(macro_samples)
    prod_macro = MultiTaskDocBrainMLP(X_all.shape[1], 96, len(DOMAIN_LABELS), len(ARCHETYPE_LABELS), epochs=44, dropout=0.15, seed=42)
    prod_macro.fit(X_all, yd_all, ya_all)

    Xs_all = featurize_micro([s.text for s in micro_samples])
    ys_all = np.array([s.role_idx for s in micro_samples], dtype=int)
    prod_micro = SingleHeadMLP(Xs_all.shape[1], 48, len(SALIENCE_LABELS), epochs=44, seed=42)
    prod_micro.fit(Xs_all, ys_all)

    # Compute exact Float32 JSON byte size vs Symmetric Int8 JSON byte size
    fp32_uncompressed_payload = {
        "macro_W1": [[round(float(v), 6) for v in row] for row in prod_macro.W1],
        "micro_W1": [[round(float(v), 6) for v in row] for row in prod_micro.W1],
        "concept_W": [[round(float(v), 6) for v in row] for row in W_concept_fp32],
    }
    fp32_matrix_bytes = len(json.dumps(fp32_uncompressed_payload).encode("utf-8"))

    unified_web_bundle = {
        "model_name": "DocBrain-Net",
        "version": "1.0.0-int8",
        "architecture": "Hierarchical Multi-Task Academic Document & Pedagogical Salience Neural Network",
        "macro_multitask": {
            "domain_labels": DOMAIN_LABELS,
            "archetype_labels": ARCHETYPE_LABELS,
            "structural_features": STRUCTURAL_FEATURE_NAMES,
            "structural_scale": 0.95,
            "hidden_dim": 96,
            "temperature_domain": T_dom,
            "temperature_archetype": T_arch,
            "ood_min_prob": 0.30,
            "ood_max_entropy": 0.84,
            "vocab": macro_vocab,
            "idf": [round(float(v), 5) for v in macro_idf],
            "W1": quantize_matrix_int8(prod_macro.W1),
            "b1": [round(float(v), 6) for v in prod_macro.b1],
            "W_domain": quantize_matrix_int8(prod_macro.W_dom),
            "b_domain": [round(float(v), 6) for v in prod_macro.b_dom],
            "W_archetype": quantize_matrix_int8(prod_macro.W_arch),
            "b_archetype": [round(float(v), 6) for v in prod_macro.b_arch],
        },
        "micro_salience": {
            "role_labels": SALIENCE_LABELS,
            "role_weights": SALIENCE_ROLE_WEIGHTS,
            "discourse_scale": 1.35,
            "hidden_dim": 48,
            "temperature": T_sal,
            "vocab": micro_vocab,
            "idf": [round(float(v), 5) for v in micro_idf],
            "W1": quantize_matrix_int8(prod_micro.W1),
            "b1": [round(float(v), 6) for v in prod_micro.b1],
            "W2": quantize_matrix_int8(prod_micro.W2),
            "b2": [round(float(v), 6) for v in prod_micro.b2],
        },
        "reranker": {
            "feature_names": RERANKER_FEATURE_NAMES,
            "coef": rerank_coef,
            "intercept": rerank_intercept,
        },
        "bilingual_768": {
            "embedding_dim": EMBEDDING_DIM,
            "concept_dim": CONCEPT_DIM,
            "hash_dim": HASH_DIM,
            "vocab": c_vocab,
            "idf": [round(float(v), 5) for v in c_idf],
            "W_concept": W_concept_q,
            "b_concept": [round(float(v), 6) for v in b_concept_fp32],
        },
    }

    bundle_json = json.dumps(unified_web_bundle, separators=(",", ":"), ensure_ascii=False)
    int8_bundle_bytes = len(bundle_json.encode("utf-8"))
    int8_matrix_only_bytes = len(
        json.dumps(
            {
                "macro_W1": unified_web_bundle["macro_multitask"]["W1"],  # type: ignore[index]
                "micro_W1": unified_web_bundle["micro_salience"]["W1"],  # type: ignore[index]
                "concept_W": W_concept_q,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )

    if web_weights_path is not None:
        web_weights_path.parent.mkdir(parents=True, exist_ok=True)
        web_weights_path.write_text(bundle_json, encoding="utf-8")

    # Compute exact parameter count
    macro_params = mt_net.W1.size + mt_net.b1.size + mt_net.W_dom.size + mt_net.b_dom.size + mt_net.W_arch.size + mt_net.b_arch.size
    single_task_mlp_params = 2 * (mt_net.W1.size + mt_net.b1.size) + mt_net.W_dom.size + mt_net.b_dom.size + mt_net.W_arch.size + mt_net.b_arch.size
    micro_params = sal_net.W1.size + sal_net.b1.size + sal_net.W2.size + sal_net.b2.size
    concept_params = W_concept_fp32.size + b_concept_fp32.size

    report = {
        "model_name": "DocBrain-Net",
        "version": "1.0.0-int8",
        "total_pipeline_seconds": round(time.perf_counter() - t_pipeline_start, 2),
        "zero_leakage_audit": leakage_audit,
        "dataset_summary": {
            "macro_documents_total": len(macro_samples),
            "macro_train_val_test": [len(tr_macro), len(va_macro), len(te_macro)],
            "macro_domains": len(DOMAIN_LABELS),
            "macro_archetypes": len(ARCHETYPE_LABELS),
            "micro_sentences_total": len(micro_samples),
            "micro_train_val_test": [len(tr_micro), len(va_micro), len(te_micro)],
            "micro_pedagogical_roles": len(SALIENCE_LABELS),
            "reranker_pairs_total": len(rerank_rows),
            "bilingual_concept_families": len(BILINGUAL_CONCEPTS),
            "long_page_compression_docs": len(long_pages),
        },
        "parameter_efficiency": {
            "macro_multitask_params": int(macro_params),
            "equivalent_single_task_mlp_params": int(single_task_mlp_params),
            "multitask_param_reduction_pct": round((1.0 - macro_params / single_task_mlp_params) * 100.0, 2),
            "micro_salience_params": int(micro_params),
            "bilingual_projector_params": int(concept_params),
            "total_neural_params": int(macro_params + micro_params + concept_params + len(rerank_coef) + 1),
        },
        "macro_heldout_metrics": {
            "domain_test_macro_f1_fp32": mt_dom_f1,
            "domain_test_macro_f1_int8": int8_dom_f1,
            "archetype_test_macro_f1_fp32": mt_arch_f1,
            "archetype_test_macro_f1_int8": int8_arch_f1,
            "joint_exact_match_fp32": mt_joint_em,
            "joint_exact_match_int8": int8_joint_em,
            "cv5_domain_macro_f1_mean": round(float(np.mean(cv_dom_f1s)), 4),
            "cv5_domain_macro_f1_std": round(float(np.std(cv_dom_f1s)), 4),
            "cv5_archetype_macro_f1_mean": round(float(np.mean(cv_arch_f1s)), 4),
            "cv5_archetype_macro_f1_std": round(float(np.std(cv_arch_f1s)), 4),
            "cv5_joint_exact_match_mean": round(float(np.mean(cv_joint_ems)), 4),
            "domain_confusion_matrix": confusion_matrix(yd_te, np.argmax(pd_te_q, axis=1)).tolist(),
            "archetype_confusion_matrix": confusion_matrix(ya_te, np.argmax(pa_te_q, axis=1)).tolist(),
        },
        "micro_salience_metrics": {
            "test_macro_f1_fp32": sal_test_f1,
            "test_macro_f1_int8": int8_sal_f1,
            "test_accuracy_int8": round(float(accuracy_score(ys_te, np.argmax(ps_te_q, axis=1))), 4),
            "ece_before_temp_scaling": sal_ece_before,
            "ece_after_temp_scaling": sal_ece_after,
            "optimal_temperature": T_sal,
        },
        "calibration_and_ood": {
            "optimal_temperature_domain": T_dom,
            "optimal_temperature_archetype": T_arch,
            "domain_ece_uncalibrated": ece_before,
            "domain_ece_calibrated": ece_after,
            "domain_brier_uncalibrated": brier_before,
            "domain_brier_calibrated": brier_after,
            "ood_noise_detection_roc_auc": ood_roc_auc,
        },
        "quantization_ablation": {
            "fp32_weight_matrices_kb": round(fp32_matrix_bytes / 1024.0, 2),
            "int8_weight_matrices_kb": round(int8_matrix_only_bytes / 1024.0, 2),
            "matrix_compression_reduction_pct": round((1.0 - int8_matrix_only_bytes / fp32_matrix_bytes) * 100.0, 2),
            "total_unified_web_bundle_kb": round(int8_bundle_bytes / 1024.0, 2),
            "domain_f1_delta_int8_vs_fp32": round(int8_dom_f1 - mt_dom_f1, 4),
            "salience_f1_delta_int8_vs_fp32": round(int8_sal_f1 - sal_test_f1, 4),
        },
        "downstream_utility_benchmarks": {
            "long_page_compression_38pct_budget": {
                "num_long_pages": len(long_pages),
                "naive_prefix_slice_retention": naive_retention,
                "docbrain_net_salience_retention": salience_retention,
                "retention_lift_points": round((salience_retention - naive_retention) * 100.0, 2),
            },
            "answer_type_salience_reranker": {
                "scenario_overlap": 0,
                "lexical_baseline_hit_at_1": base_hit1,
                "lexical_baseline_mrr": base_mrr,
                "docbrain_net_reranker_hit_at_1": rerank_hit1,
                "docbrain_net_reranker_mrr": rerank_mrr,
                "test_roc_auc": rerank_auc,
            },
            "bilingual_768d_crosslingual_retrieval": {
                "num_crosslingual_queries": total_bi_queries,
                "random_hash_recall_at_1": round(hash_r1 / total_bi_queries, 4),
                "docbrain_net_int8_recall_at_1": round(sem_r1 / total_bi_queries, 4),
                "docbrain_net_int8_recall_at_3": round(sem_r3 / total_bi_queries, 4),
                "docbrain_net_int8_mrr": round(sem_mrr / total_bi_queries, 4),
            },
        },
        "six_model_benchmark": benchmarks,
        "feature_stream_ablation": feature_ablation,
        "training_curves": mt_net.history,
    }

    (artifact_dir / "docbrain_net_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    (artifact_dir / "benchmark_6models.json").write_text(json.dumps(benchmarks, indent=2, ensure_ascii=False), encoding="utf-8")
    (artifact_dir / "ablation_study.json").write_text(
        json.dumps(
            {
                "feature_stream_ablation": feature_ablation,
                "parameter_efficiency": report["parameter_efficiency"],
                "calibration_and_ood": report["calibration_and_ood"],
                "quantization_ablation": report["quantization_ablation"],
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Train, benchmark, calibrate, and Int8-quantize DocBrain-Net.")
    parser.add_argument("--out", type=Path, default=Path("ml/artifacts/docbrain_net"))
    parser.add_argument(
        "--web-weights",
        type=Path,
        default=Path("web/src/features/analyzer/docbrain-net-weights.json"),
    )
    args = parser.parse_args()
    summary = train_and_evaluate_docbrain_net(args.out, args.web_weights)
    print(json.dumps({k: v for k, v in summary.items() if k not in ("macro_heldout_metrics", "training_curves")}, indent=2, ensure_ascii=False))
    print("MACRO METRICS:", json.dumps({k: v for k, v in summary["macro_heldout_metrics"].items() if "matrix" not in k}, indent=2))  # type: ignore[index]


if __name__ == "__main__":
    main()
