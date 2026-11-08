"""Generate ml/notebooks/docbrain_nli_kaggle.ipynb (keeps cells short + valid nbformat)."""
import json
from pathlib import Path

cells = []


def md(s):
    cells.append({"cell_type": "markdown", "metadata": {}, "source": s.strip("\n").splitlines(keepends=True)})


def code(s):
    cells.append({"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
                  "source": s.strip("\n").splitlines(keepends=True)})


md("""
# DocBrain — Huấn luyện model kiểm chứng câu trả lời (NLI 3 nhãn)

Notebook này dạy model đọc **(đoạn tài liệu, câu cần kiểm)** và trả lời 1 trong 3 nhãn:
✅ *entailment* (tài liệu có nói) · ⚠️ *neutral* (tài liệu không nói) · ❌ *contradiction* (mâu thuẫn).

**Trước khi chạy (bên phải màn hình → Settings):**
1. *Accelerator* → **GPU T4 x2**.
2. *Internet* → **On** (cần xác minh số điện thoại Kaggle).
3. *Add Input* → tìm cuộc thi **Contradictory, My Dear Watson** → Add (phải bấm *Join/I understand* luật cuộc thi trước).
4. Code: thêm Dataset chứa thư mục `ml/` của DocBrain (hoặc điền `REPO_URL` ở ô dưới nếu repo đã lên GitHub).

Chạy lần lượt từng ô từ trên xuống (hoặc *Save Version → Save & Run All* để chạy nền, tối đa 12 giờ).
""")

md("## 1. Lấy code DocBrain")
code("""
import os, glob, subprocess
REPO_URL = ""  # vd: "https://github.com/<ban>/DocBrain.git" (để trống nếu dùng Kaggle Dataset)
found = glob.glob("/kaggle/input/**/ml/src/train.py", recursive=True)
if found:
    ML = os.path.dirname(os.path.dirname(found[0]))
elif REPO_URL:
    subprocess.run(["git", "clone", "--depth", "1", REPO_URL, "/kaggle/working/DocBrain"], check=True)
    ML = "/kaggle/working/DocBrain/ml"
else:
    raise SystemExit("Chưa có code: thêm Dataset chứa thư mục ml/ hoặc điền REPO_URL")
print("ML folder:", ML)
""")

md("## 2. Cài thư viện (torch đã có sẵn trên Kaggle, không cài lại)")
code("""
!pip install -q -r {ML}/requirements.txt
!nvidia-smi --query-gpu=name,memory.total --format=csv
""")

md("""
## 3. Chuẩn bị dữ liệu (ML01)
Gộp **Kaggle Watson** (vi+en) + **XNLI** (vi, en) + **ViNLI** (tiếng Việt viết gốc), làm sạch, bỏ trùng,
rồi chia train/val/test **theo câu tiền đề** (cùng một đoạn văn không bao giờ vừa ở train vừa ở test → điểm số trung thực).
""")
code("""
WATSON = glob.glob("/kaggle/input/**/contradictory-my-dear-watson/train.csv", recursive=True)
WATSON = WATSON[0] if WATSON else glob.glob("/kaggle/input/**/train.csv", recursive=True)[0]
DATA = "/kaggle/working/data"
!python {ML}/src/data_prep.py --watson-csv {WATSON} --xnli-train-per-lang 30000 --out-dir {DATA}
""")

md("## 4. Mốc so sánh: TF-IDF + Logistic Regression (model cổ điển, vài phút trên CPU)")
code("""
OUT = "/kaggle/working/out"
!python {ML}/src/baseline.py --data-dir {DATA} --out-dir {OUT}/baseline
""")

md("""
## 5. Fine-tune 3 model transformer (ML02)
Mỗi model ~30–90 phút trên T4 (tuỳ số dòng). `max_len=128` vì câu NLI thường ngắn → nhanh gấp ~2 lần so với 256.
Muốn chạy thử nhanh: thêm `--max-train-samples 2000`.
""")
code("""
MODELS = {
    "minilm":   dict(model="microsoft/Multilingual-MiniLM-L12-H384", lr=5e-5, bs=32),
    "xlmr":     dict(model="FacebookAI/xlm-roberta-base",            lr=2e-5, bs=16),
    "mdeberta": dict(model="microsoft/mdeberta-v3-base",             lr=2e-5, bs=16),
}
EPOCHS, MAX_LEN = 3, 128
""")
code("""
for name, c in MODELS.items():
    print("=" * 20, name)
    !python {ML}/src/train.py --data-dir {DATA} --model {c['model']} --out-dir {OUT}/{name} \\
        --epochs {EPOCHS} --lr {c['lr']} --batch-size {c['bs']} --max-len {MAX_LEN} --fp16
""")

md("## 6. Bảng so sánh (điểm trên tập test — dữ liệu model chưa từng thấy)")
code("""
import json, pandas as pd
rows = []
for name in ["baseline", *MODELS]:
    p = f"{OUT}/{name}/metrics.json"
    if not os.path.exists(p):
        continue
    m = json.load(open(p, encoding="utf-8"))
    t = m["test"]
    rows.append({"model": name, "params": m.get("n_params"), "train_s": m.get("train_seconds"),
                 "val_macro_f1": m["val"]["macro_f1"], "test_acc": t["accuracy"], "test_macro_f1": t["macro_f1"],
                 "test_f1_vi": t["per_lang"].get("vi", {}).get("macro_f1"),
                 "test_f1_en": t["per_lang"].get("en", {}).get("macro_f1")})
table = pd.DataFrame(rows).sort_values("val_macro_f1", ascending=False)
table.to_csv(f"{OUT}/comparison.csv", index=False)
table
""")

md("""
## 7. Nén model tốt nhất sang ONNX int8 (ML03)
Chọn model có **macro-F1 trên tập val** cao nhất (không chọn theo test để tránh "học tủ" tập test),
rồi so độ chính xác & tốc độ trước/sau khi nén.
""")
code("""
best = table[table.model != "baseline"].iloc[0]["model"]
print("Best:", best)
!python {ML}/src/export_onnx.py --model-dir {OUT}/{best}/best_model --data-dir {DATA} \\
    --out-dir {OUT}/onnx_{best} --max-len {MAX_LEN}
print(open(f"{OUT}/onnx_{best}/onnx_report.json", encoding="utf-8").read()[:1500])
""")

md("""
## 8. Kết quả
Toàn bộ nằm trong `/kaggle/working/out` (tab *Output* sau khi Save Version):
`comparison.csv`, `*/metrics.json`, `*/test_predictions.csv`, `onnx_<best>/onnx_int8/` (model để deploy).
Bước đưa model lên Hugging Face Hub cần token của bạn → làm sau, không lưu token trong notebook.
""")

nb = {"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                                   "language_info": {"name": "python"}},
      "nbformat": 4, "nbformat_minor": 5}
out = Path(__file__).resolve().parents[1] / "notebooks" / "docbrain_nli_kaggle.ipynb"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(nb, ensure_ascii=False, indent=1), encoding="utf-8")
print("wrote", out)
