FROM python:3.11-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ORT_NUM_THREADS=2 \
    NLI_MODEL_DIR=/app/model

RUN pip install --no-cache-dir \
    fastapi==0.115.12 \
    uvicorn==0.34.0 \
    onnxruntime==1.21.0 \
    transformers==4.51.3 \
    numpy==2.2.4

COPY src/nli_server.py /app/nli_server.py
# Copy exported int8 ONNX model folder into /app/model before building for HF Space
EXPOSE 7860

CMD ["uvicorn", "nli_server:create_app", "--factory", "--host", "0.0.0.0", "--port", "7860"]

