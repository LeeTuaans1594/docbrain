"""ML02 — Fine-tune a multilingual transformer for 3-class NLI (sequence-pair classification).

Input : parquet files from data_prep.py (train/val/test).
Output: <out-dir>/best_model (model + tokenizer), metrics.json, test_predictions.csv

    # Kaggle GPU (T4)
    python ml/src/train.py --data-dir /kaggle/working/data --model microsoft/mdeberta-v3-base \
        --out-dir /kaggle/working/out/mdeberta --epochs 3 --lr 2e-5 --batch-size 16 --max-len 256 --fp16
    # CPU smoke test with a tiny random model
    python ml/src/train.py --data-dir ml/data/fixture --model hf-internal-testing/tiny-xlm-roberta \
        --out-dir ml/outputs/smoke --epochs 1 --batch-size 8 --max-len 64
"""
from __future__ import annotations

import argparse
import json
import shutil
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from datasets import Dataset
from sklearn.metrics import accuracy_score, f1_score
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    DataCollatorWithPadding,
    Trainer,
    TrainingArguments,
    set_seed,
)

from metrics import LABEL_NAMES, compute_metrics, format_summary, save_json

# microsoft/Multilingual-MiniLM-L12-H384 ships a BertModel but uses the XLM-R tokenizer; its model card says
# AutoTokenizer will not work, so we load the tokenizer from xlm-roberta-base explicitly.
TOKENIZER_OVERRIDES = {"microsoft/Multilingual-MiniLM-L12-H384": "FacebookAI/xlm-roberta-base"}


def trainer_metrics(eval_pred):
    logits, labels = eval_pred
    preds = np.argmax(logits, axis=-1)
    return {"accuracy": accuracy_score(labels, preds), "macro_f1": f1_score(labels, preds, average="macro")}


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--model", required=True, help="HF model id or local path")
    ap.add_argument("--tokenizer", default=None, help="override tokenizer id (auto for Multilingual-MiniLM)")
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--max-len", type=int, default=256)
    ap.add_argument("--epochs", type=float, default=3)
    ap.add_argument("--lr", type=float, default=2e-5)
    ap.add_argument("--batch-size", type=int, default=16)
    ap.add_argument("--grad-accum", type=int, default=1)
    ap.add_argument("--weight-decay", type=float, default=0.01)
    ap.add_argument("--warmup-ratio", type=float, default=0.1)
    ap.add_argument("--fp16", action="store_true", help="mixed precision (GPU only, e.g. Kaggle T4)")
    ap.add_argument("--max-train-samples", type=int, default=0, help="0 = use all")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--keep-checkpoints", action="store_true")
    args = ap.parse_args(argv)

    set_seed(args.seed)
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    d = Path(args.data_dir)
    train_df, val_df, test_df = (pd.read_parquet(d / f"{s}.parquet") for s in ("train", "val", "test"))
    if args.max_train_samples:
        train_df = train_df.sample(n=min(len(train_df), args.max_train_samples), random_state=args.seed)

    fp16 = args.fp16 and torch.cuda.is_available()
    if args.fp16 and not fp16:
        print("[warn] --fp16 requested but no CUDA GPU found -> training in fp32")

    tok_id = args.tokenizer or TOKENIZER_OVERRIDES.get(args.model, args.model)
    tok = AutoTokenizer.from_pretrained(tok_id)
    model = AutoModelForSequenceClassification.from_pretrained(
        args.model,
        num_labels=3,
        id2label=dict(enumerate(LABEL_NAMES)),
        label2id={n: i for i, n in enumerate(LABEL_NAMES)},
        pad_token_id=tok.pad_token_id,  # MiniLM config says 0 but the XLM-R tokenizer pads with 1
        ignore_mismatched_sizes=True,  # replace any pre-existing classification head
    )
    n_params = sum(p.numel() for p in model.parameters())
    # never tokenize longer than the model's position table (XLM-R/RoBERTa reserve 2 positions: pad offset)
    max_pos = getattr(model.config, "max_position_embeddings", None)
    if max_pos:
        usable = max_pos - 2 if model.config.model_type in ("xlm-roberta", "roberta") else max_pos
        if args.max_len > usable:
            print(f"[warn] --max-len {args.max_len} > model limit {usable}; using {usable}")
            args.max_len = usable

    def encode(batch):
        enc = tok(batch["premise"], batch["hypothesis"], truncation=True, max_length=args.max_len)
        enc["labels"] = batch["label"]
        return enc

    def to_ds(df):
        ds = Dataset.from_pandas(df[["premise", "hypothesis", "label"]].reset_index(drop=True))
        return ds.map(encode, batched=True, remove_columns=["premise", "hypothesis", "label"])

    train_ds, val_ds, test_ds = to_ds(train_df), to_ds(val_df), to_ds(test_df)

    targs = TrainingArguments(
        output_dir=str(out / "checkpoints"),
        eval_strategy="epoch",
        save_strategy="epoch",
        load_best_model_at_end=True,
        metric_for_best_model="macro_f1",
        greater_is_better=True,
        save_total_limit=1,
        learning_rate=args.lr,
        per_device_train_batch_size=args.batch_size,
        per_device_eval_batch_size=args.batch_size * 2,
        gradient_accumulation_steps=args.grad_accum,
        num_train_epochs=args.epochs,
        weight_decay=args.weight_decay,
        warmup_ratio=args.warmup_ratio,
        fp16=fp16,
        logging_steps=50,
        report_to="none",
        seed=args.seed,
    )
    trainer = Trainer(
        model=model,
        args=targs,
        train_dataset=train_ds,
        eval_dataset=val_ds,
        data_collator=DataCollatorWithPadding(tok),
        processing_class=tok,
        compute_metrics=trainer_metrics,
    )
    t0 = time.time()
    trainer.train()
    train_s = time.time() - t0

    result = {
        "model": args.model,
        "tokenizer": tok_id,
        "n_params": n_params,
        "n_train": len(train_df),
        "train_seconds": round(train_s, 1),
        "hparams": {k: v for k, v in vars(args).items() if k not in ("data_dir", "out_dir")},
        "device": "cuda" if torch.cuda.is_available() else "cpu",
        "fp16": fp16,
    }
    for name, ds, df in (("val", val_ds, val_df), ("test", test_ds, test_df)):
        if len(df) == 0:
            continue
        pred = trainer.predict(ds)
        y_pred = pred.predictions.argmax(-1)
        m = compute_metrics(df["label"].values, y_pred, df["lang"].values, df["source"].values)
        result[name] = m
        print(format_summary(f"{args.model}/{name}", m))
        if name == "test":
            df.assign(pred=y_pred).to_csv(out / "test_predictions.csv", index=False, encoding="utf-8")

    best = out / "best_model"
    trainer.save_model(str(best))
    tok.save_pretrained(str(best))
    save_json(result, out / "metrics.json")
    if not args.keep_checkpoints:
        shutil.rmtree(out / "checkpoints", ignore_errors=True)
    print(json.dumps({k: result[k] for k in ("model", "n_params", "train_seconds")}, indent=2))
    print(f"Saved {best} and {out / 'metrics.json'}")


if __name__ == "__main__":
    main()
