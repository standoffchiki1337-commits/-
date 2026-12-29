FROM denoland/deno:bin AS deno
FROM python:3.12-slim-bookworm
COPY --from=deno /deno /usr/local/bin/deno
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 CLIP_MODELS=/app/models
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libgomp1 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY engine/analyze.py ./
RUN python analyze.py models
COPY engine/pipeline.py engine/api.py ./
RUN useradd -m clipring
USER clipring
CMD ["sh","-c","exec uvicorn api:app --workers 1 --no-access-log --host 0.0.0.0 --port ${PORT:-10000}"]
