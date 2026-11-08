"""ML03 — FastAPI ONNX Runtime server for Hugging Face Spaces (`POST /verify`, `GET /health`).

Loads a quantized int8 ONNX model exported by `export_onnx.py` (from local `--model-dir` or
`NLI_MODEL_DIR` env var) and serves batch NLI verification for DocBrain (`HfNliAdapter`).
"""
from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Literal

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
from transformers import AutoTokenizer

LABELS: tuple[Literal["entailment", "neutral", "contradiction"], ...] = (
    "entailment",
    "neutral",
    "contradiction",
)


class PairInput(BaseModel):
    premise: str = Field(..., min_length=1, max_length=4000)
    hypothesis: str = Field(..., min_length=1, max_length=2000)


class VerifyRequest(BaseModel):
    pairs: list[PairInput] = Field(..., min_length=1, max_length=64)


class VerdictOutput(BaseModel):
    label: Literal["entailment", "neutral", "contradiction"]
    confidence: float


class VerifyResponse(BaseModel):
    verdicts: list[VerdictOutput]
    latency_ms: float


def _softmax(x: np.ndarray) -> np.ndarray:
    shifted = x - np.max(x, axis=-1, keepdims=True)
    e = np.exp(shifted)
    return e / np.sum(e, axis=-1, keepdims=True)


class OnnxNliEngine:
    def __init__(self, model_dir: str | Path, max_len: int = 256):
        self.model_dir = Path(model_dir)
        self.max_len = max_len
        self.tokenizer = AutoTokenizer.from_pretrained(str(self.model_dir))
        so = ort.SessionOptions()
        so.intra_op_num_threads = int(os.environ.get("ORT_NUM_THREADS", "2"))
        self.session = ort.InferenceSession(
            str(self.model_dir / "model.onnx"),
            so,
            providers=["CPUExecutionProvider"],
        )
        self.input_names = [inp.name for inp in self.session.get_inputs()]

    def predict(self, pairs: list[PairInput]) -> list[VerdictOutput]:
        enc = self.tokenizer(
            [p.premise for p in pairs],
            [p.hypothesis for p in pairs],
            truncation=True,
            max_length=self.max_len,
            padding=True,
            return_tensors="np",
        )
        feed = {name: enc[name].astype(np.int64) for name in self.input_names if name in enc}
        logits = self.session.run(["logits"], feed)[0]
        probs = _softmax(logits)
        out: list[VerdictOutput] = []
        for row in probs:
            idx = int(np.argmax(row))
            out.append(
                VerdictOutput(
                    label=LABELS[idx],
                    confidence=round(float(row[idx]), 4),
                )
            )
        return out


def create_app(model_dir: str | Path | None = None, secret: str | None = None) -> FastAPI:
    resolved_dir = model_dir or os.environ.get("NLI_MODEL_DIR", "ml/outputs/onnx_smoke/onnx_int8")
    expected_secret = secret if secret is not None else os.environ.get("NLI_SERVICE_SECRET", "")
    engine = OnnxNliEngine(resolved_dir)
    app = FastAPI(title="DocBrain NLI Verifier", version="1.0.0")

    @app.get("/health")
    def health():
        return {"status": "ok", "model_dir": str(resolved_dir)}

    @app.post("/verify", response_model=VerifyResponse)
    def verify(
        req: VerifyRequest,
        x_nli_secret: str | None = Header(default=None),
    ):
        if expected_secret and x_nli_secret != expected_secret:
            raise HTTPException(status_code=401, detail="unauthorized")
        t0 = time.perf_counter()
        verdicts = engine.predict(req.pairs)
        ms = round((time.perf_counter() - t0) * 1000, 2)
        return VerifyResponse(verdicts=verdicts, latency_ms=ms)

    return app

