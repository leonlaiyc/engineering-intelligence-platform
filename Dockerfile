# Equipment Investigation Workbench – backend + static frontend in one container.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8080 \
    EIW_APP__ENVIRONMENT=demo

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ backend/
COPY config/ config/
COPY scripts/build_dataset.py scripts/
COPY knowledge/source_manifest.json knowledge/image_captions.json knowledge/
COPY knowledge/index/ knowledge/index/
COPY knowledge/images/ knowledge/images/
COPY knowledge/restricted/ knowledge/restricted/
COPY frontend/ frontend/

# Deterministic synthetic dataset (fixed seed) and the embedding model are baked into the image,
# so a cold start needs no network access and no third-party downloads at runtime.
RUN python scripts/build_dataset.py \
 && python -c "import sys; sys.path.insert(0,'backend'); from workbench.knowledge.index import FastEmbedEmbedder as E; E('sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2', '.cache/fastembed')" \
 && rm -f evaluation/ground_truth/ground_truth.json

RUN useradd --create-home appuser && mkdir -p var && chown -R appuser /app
USER appuser

EXPOSE 8080
CMD ["sh", "-c", "uvicorn workbench.api:app --app-dir backend --host 0.0.0.0 --port ${PORT}"]
