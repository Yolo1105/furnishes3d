FROM python:3.11-slim

WORKDIR /app

# System deps:
#   libgeos-dev        — for shapely (v2 WFC/placement geometry)
#   libspatialindex-dev — for rtree (v2 collision index)
#   libgl1-mesa-glx    — for opencv-python-headless
#   libglib2.0-0       — transitive opencv dep
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgeos-dev \
    libspatialindex-dev \
    libgl1-mesa-glx \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# Install Python deps
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy app + all three bundles
COPY app/        ./app/
COPY tests/      ./tests/
COPY v2_bundle/  ./v2_bundle/
COPY idg_bundle/ ./idg_bundle/
COPY budget_bundle/ ./budget_bundle/

ENV PORT=8000
ENV PYTHONUNBUFFERED=1

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
