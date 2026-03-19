# AI and ML in RL Parking

This document explains what AI/ML is currently used in the RL Parking system, where it runs, and how to operate it.

## 1) AI/ML Architecture at a Glance

The system uses a **hybrid guidance engine**:

- **Primary online guidance API** in `apps/api/src/routes/guidance.ts`
- **Deterministic heuristic model** in `apps/api/src/lib/prediction.ts` (always available)
- **Optional ML microservice** in `services/guidance/app.py`
- **Offline trainer** in `services/guidance/train.py`

At runtime:

- If `ML_GUIDANCE_ENABLED=true` and ML service is reachable, API uses **ML-assisted predictions**.
- If ML is disabled/unavailable, API automatically falls back to the **heuristic engine**.

## 2) Heuristic "AI" Used in Production

The heuristic engine is implemented in:

- `computeFeatures(...)`
- `predictCongestion(...)`
- `recommendZones(...)`

in `apps/api/src/lib/prediction.ts`.

### What it computes

For each zone it computes:

- occupancy percent
- trend net (`recentStarts - recentEnds`)
- demand pressure
- congestion score
- confidence score
- demand class (`low`, `medium`, `high`, `critical`)
- likely-to-fill estimate
- suggested rate per minute
- recommendation score/reason

This is deterministic, fast, and robust (no external model file required).

## 3) ML Model Used

The ML service in `services/guidance/app.py` loads an optional `.joblib` model.

### Current trained model family

Training code (`services/guidance/train.py`) uses:

- **`HistGradientBoostingRegressor`** from scikit-learn

The service currently labels loaded model version as:

- `lightgbm-v1` (version string in service output)

> Note: the trainer currently fits `HistGradientBoostingRegressor` (not LightGBM package directly). The `modelVersion` label can be renamed later if you want strict naming consistency.

### Inference endpoint

- `POST /predict/zone-demand`
- Health check: `GET /health`

## 4) Features Used by ML

The training/inference feature vector includes:

- `occupancy_percent`
- `traffic_index`
- `trend_net`
- `active_sessions`
- `capacity`
- `base_rate_per_min`

Target:

- future occupancy percent at a configurable horizon (default 30 minutes).

## 5) Training Data Source

Primary source:

- `occupancy_snapshots` joined with `zones`

Automatic fallback if snapshots are empty:

- derived pseudo-snapshots from `parking_sessions` start/end event stream

This fallback is implemented in `services/guidance/train.py`.

## 6) Traffic Signal Integration

Guidance traffic signals are blended into scoring in `apps/api/src/routes/guidance.ts`:

- live traffic via TomTom when configured
- heuristic traffic fallback otherwise

This affects congestion estimation and ranking quality.

## 7) Runtime Control via Environment

In `apps/api/.env` / `apps/api/src/env.ts`:

- `ML_GUIDANCE_ENABLED` (true/false)
- `ML_GUIDANCE_URL` (URL of guidance ML service)
- `ML_GUIDANCE_TIMEOUT_MS` (request timeout)

## 8) Operational Commands

From repo root:

```bash
npm run ml:install
npm run ml:train
npm run ml:serve
```

Direct service workflow:

```bash
cd services/guidance
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python train.py --horizon-minutes 30
uvicorn app:app --host 0.0.0.0 --port 8001 --reload
```

## 9) What Users See in Admin

Admin dashboard displays ML/heuristic state from guidance summary:

- prediction source: `ml` or `heuristic`
- model version

This is surfaced in `apps/admin-web/app/dashboard/page.tsx`.

## 10) Recommendation for Next Iteration

For stronger AI maturity:

- store model metadata/version from trainer in a registry table
- calibrate model version naming (`hgb-v1` vs `lightgbm-v1`)
- add offline evaluation dashboards (MAE/RMSE trends by week/zone)
- introduce feature drift checks and retraining schedule automation

