"""ML03 — Export the fine-tuned model to ONNX, quantize to int8, compare fp32 vs int8.

Why: the NLI service runs on a free CPU host (HF Space). ONNX Runtime + int8 dynamic quantization
makes the model ~4x smaller and usually faster on CPU, at a small accuracy cost that we MEASURE here.

Approach (see docs/features/ML01_ML02_nli_training.md): torch.onnx.export (TorchScript exporter) +
onnxruntime.quantization.quantize_dynamic. We do not depend on `optimum-onnx` because its latest
release (0.1.0) pins transformers<4.58 / optimum~=2.1; the plain torch+onnxruntime path has no such pin.

    python ml/src/export_onnx.py --model-dir ml/outputs/smoke_xlmr/best_model \
        --data-dir ml/data/fixture --out-dir ml/outputs/onnx_smoke --max-len 64
Outputs: <out>/onnx_fp32/{model.onnx, tokenizer files, config.json}, <out>/onnx_int8/..., onnx_report.json
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
import pandas as pd
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from metrics import compute_metrics, format_summary, save_json


class _Wrapper(torch.nn.Module):
    """Fix the positional input order so export does not depend on each model's forward signature."""

    def __init__(self, model, names):
        super().__init__()
        self.model, self.names = model, names

    def forward(self, *tensors):
        return self.model(**dict(zip(self.names, tensors))).logits


def export_fp32(model, tok, out_dir: Path, max_len: int, opset: int) -> list[str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    dummy = tok(["Tài liệu nói rằng nước sôi ở 100 độ C."], ["Nước sôi ở 100 độ C."],
                truncation=True, max_length=max_len, return_tensors="pt")
    names = [n for n in ("input_ids", "attention_mask", "token_type_ids") if n in dummy]
    dyn = {n: {0: "batch", 1: "sequence"} for n in names}
    dyn["logits"] = {0: "batch"}
    torch.onnx.export(
        _Wrapper(model, names).eval(),
        tuple(dummy[n] for n in names),
        str(out_dir / "model.onnx"),
        input_names=names,
        output_names=["logits"],
        dynamic_axes=dyn,
        opset_version=opset,
        dynamo=False,
    )
    tok.save_pretrained(out_dir)
    model.config.save_pretrained(out_dir)
    return names


def run_onnx(path: Path, tok, df: pd.DataFrame, names, max_len: int, batch_size: int, latency_n: int):
    so = ort.SessionOptions()
    sess = ort.InferenceSession(str(path), so, providers=["CPUExecutionProvider"])
    preds = []
    for i in range(0, len(df), batch_size):
        b = df.iloc[i : i + batch_size]
        enc = tok(list(b["premise"]), list(b["hypothesis"]), truncation=True, max_length=max_len,
                  padding=True, return_tensors="np")
        logits = sess.run(["logits"], {n: enc[n].astype(np.int64) for n in names})[0]
        preds.append(logits.argmax(-1))
    preds = np.concatenate(preds) if preds else np.array([], dtype=int)
    # latency: one pair at a time (what the /verify API sees per claim), after a warm-up call
    lat = []
    sample = df.head(latency_n)
    for j, (_, r) in enumerate(sample.iterrows()):
        enc = tok([r["premise"]], [r["hypothesis"]], truncation=True, max_length=max_len, return_tensors="np")
        feed = {n: enc[n].astype(np.int64) for n in names}
        t = time.perf_counter()
        sess.run(["logits"], feed)
        if j > 0 or len(sample) == 1:
            lat.append((time.perf_counter() - t) * 1000)
    return preds, {
        "latency_ms_p50": round(float(np.median(lat)), 3) if lat else None,
        "latency_ms_p95": round(float(np.percentile(lat, 95)), 3) if lat else None,
        "latency_pairs": len(lat),
    }


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model-dir", required=True, help="best_model folder saved by train.py")
    ap.add_argument("--data-dir", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--split", default="test")
    ap.add_argument("--max-len", type=int, default=256)
    ap.add_argument("--opset", type=int, default=17)
    ap.add_argument("--batch-size", type=int, default=32)
    ap.add_argument("--latency-samples", type=int, default=200)
    args = ap.parse_args(argv)

    out = Path(args.out_dir)
    tok = AutoTokenizer.from_pretrained(args.model_dir)
    model = AutoModelForSequenceClassification.from_pretrained(args.model_dir).eval()
    df = pd.read_parquet(Path(args.data_dir) / f"{args.split}.parquet")

    fp32_dir, int8_dir = out / "onnx_fp32", out / "onnx_int8"
    names = export_fp32(model, tok, fp32_dir, args.max_len, args.opset)
    int8_dir.mkdir(parents=True, exist_ok=True)
    quantize_dynamic(str(fp32_dir / "model.onnx"), str(int8_dir / "model.onnx"), weight_type=QuantType.QInt8)
    tok.save_pretrained(int8_dir)
    model.config.save_pretrained(int8_dir)

    report = {"model_dir": args.model_dir, "split": args.split, "inputs": names, "cpu_threads": torch.get_num_threads()}

    # parity check: ONNX fp32 must reproduce PyTorch logits (catches broken exports / dynamic-shape bugs)
    chk = df.head(16)
    if len(chk):
        enc = tok(list(chk["premise"]), list(chk["hypothesis"]), truncation=True, max_length=args.max_len,
                  padding=True, return_tensors="pt")
        with torch.no_grad():
            pt_logits = model(**{n: enc[n] for n in names}).logits.numpy()
        sess = ort.InferenceSession(str(fp32_dir / "model.onnx"), providers=["CPUExecutionProvider"])
        ox_logits = sess.run(["logits"], {n: enc[n].numpy().astype(np.int64) for n in names})[0]
        report["torch_vs_onnx_fp32_max_abs_diff"] = float(np.abs(pt_logits - ox_logits).max())
        print(f"parity torch vs onnx-fp32: max|diff| = {report['torch_vs_onnx_fp32_max_abs_diff']:.2e}")
    preds = {}
    for name, d in (("fp32", fp32_dir), ("int8", int8_dir)):
        p, lat = run_onnx(d / "model.onnx", tok, df, names, args.max_len, args.batch_size, args.latency_samples)
        m = compute_metrics(df["label"].values, p, df["lang"].values, df["source"].values)
        m.update(lat)
        m["size_mb"] = round((d / "model.onnx").stat().st_size / 2**20, 2)
        report[name] = m
        preds[name] = p
        print(format_summary(f"onnx-{name}", m), f"\n    size={m['size_mb']}MB p50={lat['latency_ms_p50']}ms")
    report["fp32_int8_agreement"] = float((preds["fp32"] == preds["int8"]).mean()) if len(df) else None
    report["delta_accuracy_int8_minus_fp32"] = report["int8"]["accuracy"] - report["fp32"]["accuracy"]
    save_json(report, out / "onnx_report.json")
    print(f"agreement fp32 vs int8 = {report['fp32_int8_agreement']}; saved {out / 'onnx_report.json'}")


if __name__ == "__main__":
    main()
