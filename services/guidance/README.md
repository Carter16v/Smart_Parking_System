# Guidance ML Service (Initial Scaffold)

This service provides ML-ready zone demand inference for IntelliPark.

## Endpoints

- `GET /health`
- `POST /predict/zone-demand`

## Run locally

```bash
cd services/guidance
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8001 --reload
```

## Optional trained model

If you have a trained sklearn/lightgbm-compatible model with `.predict(...)`,
set:

```bash
export GUIDANCE_MODEL_PATH=models/zone_demand_model.joblib
```

When no model file is found, the service uses a deterministic heuristic fallback.

## Train a real model from DB snapshots

The trainer builds a zone-demand regressor from `occupancy_snapshots` + `zones`
and saves a `joblib` model that `app.py` can load directly.

```bash
cd services/guidance
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Uses DATABASE_URL from environment or apps/api/.env
python train.py --horizon-minutes 30
```

If `occupancy_snapshots` is empty, the trainer automatically falls back to
deriving pseudo-snapshots from `parking_sessions` start/end events.

Outputs:

- `models/zone_demand_model.joblib`
- `models/training_metrics.json`

Then run inference with the trained model:

```bash
export GUIDANCE_MODEL_PATH=models/zone_demand_model.joblib
uvicorn app:app --host 0.0.0.0 --port 8001 --reload
```
