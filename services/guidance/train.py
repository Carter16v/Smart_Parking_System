from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sqlalchemy import create_engine


FEATURE_COLUMNS = [
    "occupancy_percent",
    "traffic_index",
    "trend_net",
    "active_sessions",
    "capacity",
    "base_rate_per_min",
]


def _normalize_sqlalchemy_url(raw_url: str) -> str:
    value = raw_url.strip()
    if value.startswith("mysql://"):
        return value.replace("mysql://", "mysql+pymysql://", 1)
    return value


def _load_database_url() -> str:
    root = Path(__file__).resolve().parents[2]
    load_dotenv(root / "apps" / "api" / ".env", override=False)
    db_url = os.getenv("DATABASE_URL", "").strip()
    if not db_url:
        raise RuntimeError("DATABASE_URL is not set. Add it to apps/api/.env or environment.")
    return _normalize_sqlalchemy_url(db_url)


def _load_snapshots(db_url: str) -> pd.DataFrame:
    engine = create_engine(db_url, pool_pre_ping=True)
    query = """
        SELECT
          os.zone_id,
          os.occupied,
          os.recorded_at,
          z.capacity,
          z.rate_per_min
        FROM occupancy_snapshots os
        INNER JOIN zones z ON z.id = os.zone_id
        WHERE z.capacity > 0
        ORDER BY os.zone_id, os.recorded_at
    """
    df = pd.read_sql(query, engine)
    if not df.empty:
        df["data_source"] = "occupancy_snapshots"
        return df

    # Fallback: derive pseudo-snapshots from session start/end events.
    events_query = """
        SELECT zone_id, started_at AS event_at, 1 AS delta
        FROM parking_sessions
        WHERE started_at IS NOT NULL
        UNION ALL
        SELECT zone_id, ended_at AS event_at, -1 AS delta
        FROM parking_sessions
        WHERE ended_at IS NOT NULL
    """
    events = pd.read_sql(events_query, engine)
    if events.empty:
        raise RuntimeError(
            "No occupancy snapshots found, and no session events available to bootstrap training data."
        )

    zones = pd.read_sql(
        "SELECT id AS zone_id, capacity, rate_per_min FROM zones WHERE capacity > 0",
        engine,
    )
    if zones.empty:
        raise RuntimeError("No zones with capacity found; cannot build training dataset.")

    events["event_at"] = pd.to_datetime(events["event_at"], utc=True, errors="coerce")
    events = events.dropna(subset=["event_at"])
    if events.empty:
        raise RuntimeError("Session events exist but have invalid timestamps.")

    events = events.sort_values(["zone_id", "event_at"]).reset_index(drop=True)
    events["occupied"] = events.groupby("zone_id")["delta"].cumsum().clip(lower=0)
    derived = events.rename(columns={"event_at": "recorded_at"})[["zone_id", "occupied", "recorded_at"]]
    merged = derived.merge(zones, on="zone_id", how="inner")
    if merged.empty:
        raise RuntimeError("Could not join derived occupancy events with zones.")
    merged["data_source"] = "derived_from_parking_sessions"
    return merged


def _build_training_frame(df: pd.DataFrame, horizon_minutes: int) -> pd.DataFrame:
    frame = df.copy()
    frame["recorded_at"] = pd.to_datetime(frame["recorded_at"], utc=True, errors="coerce")
    frame = frame.dropna(subset=["recorded_at"]).sort_values(["zone_id", "recorded_at"]).reset_index(drop=True)
    frame["occupied"] = frame["occupied"].astype(float)
    frame["capacity"] = frame["capacity"].astype(float).clip(lower=1)
    frame["base_rate_per_min"] = frame["rate_per_min"].astype(float)
    frame["active_sessions"] = frame["occupied"]
    frame["occupancy_percent"] = (frame["active_sessions"] / frame["capacity"] * 100.0).clip(0, 100)
    frame["trend_net"] = frame.groupby("zone_id")["active_sessions"].diff().fillna(0.0)
    flow_ratio = (frame["trend_net"].abs() / frame["capacity"]).clip(0, 1)
    frame["traffic_index"] = (frame["occupancy_percent"] * 0.65 + flow_ratio * 35.0).clip(0, 100)

    frame["target_at"] = frame["recorded_at"] + pd.Timedelta(minutes=horizon_minutes)
    future = frame[["zone_id", "recorded_at", "occupancy_percent"]].rename(
        columns={
            "recorded_at": "future_recorded_at",
            "occupancy_percent": "target_occupancy_percent",
        }
    )

    tolerance = pd.Timedelta(minutes=max(90, horizon_minutes * 2))

    # Use per-zone merge_asof for compatibility across pandas versions,
    # avoiding global sort-order edge cases with by+on keys.
    merged_parts: list[pd.DataFrame] = []
    zone_ids = frame["zone_id"].dropna().unique().tolist()
    for zone_id in zone_ids:
        left = frame.loc[frame["zone_id"] == zone_id].sort_values("target_at")
        right = (
            future.loc[future["zone_id"] == zone_id, ["future_recorded_at", "target_occupancy_percent"]]
            .sort_values("future_recorded_at")
        )
        if left.empty or right.empty:
            continue
        part = pd.merge_asof(
            left,
            right,
            left_on="target_at",
            right_on="future_recorded_at",
            direction="forward",
            tolerance=tolerance,
        )
        merged_parts.append(part)

    if not merged_parts:
        return frame.iloc[0:0].copy()

    merged = pd.concat(merged_parts, ignore_index=True)
    merged = merged.dropna(subset=["target_occupancy_percent"]).reset_index(drop=True)
    return merged


def _time_split(df: pd.DataFrame, test_ratio: float = 0.2) -> tuple[pd.DataFrame, pd.DataFrame]:
    if len(df) < 20:
        raise RuntimeError("Not enough training rows after feature/label construction.")
    cutoff = int(len(df) * (1 - test_ratio))
    cutoff = max(10, min(cutoff, len(df) - 5))
    return df.iloc[:cutoff].copy(), df.iloc[cutoff:].copy()


def train_model(horizon_minutes: int, output_model_path: Path, output_metrics_path: Path) -> None:
    db_url = _load_database_url()
    raw = _load_snapshots(db_url)
    prepared = _build_training_frame(raw, horizon_minutes=horizon_minutes)
    train_df, test_df = _time_split(prepared, test_ratio=0.2)

    X_train = train_df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y_train = train_df["target_occupancy_percent"].to_numpy(dtype=np.float64)
    X_test = test_df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y_test = test_df["target_occupancy_percent"].to_numpy(dtype=np.float64)

    model = HistGradientBoostingRegressor(
        loss="squared_error",
        max_depth=6,
        max_leaf_nodes=31,
        learning_rate=0.05,
        max_iter=300,
        random_state=42,
    )
    model.fit(X_train, y_train)
    pred = model.predict(X_test)

    mae = float(mean_absolute_error(y_test, pred))
    rmse = float(np.sqrt(mean_squared_error(y_test, pred)))
    data_source = str(raw["data_source"].iloc[0]) if "data_source" in raw.columns and len(raw.index) > 0 else "unknown"
    metrics = {
        "model": "HistGradientBoostingRegressor",
        "modelVersion": "hgb-v1",
        "horizonMinutes": horizon_minutes,
        "dataSource": data_source,
        "rows": {
            "total": int(len(prepared)),
            "train": int(len(train_df)),
            "test": int(len(test_df)),
        },
        "metrics": {
            "mae": round(mae, 4),
            "rmse": round(rmse, 4),
        },
        "features": FEATURE_COLUMNS,
    }

    output_model_path.parent.mkdir(parents=True, exist_ok=True)
    output_metrics_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, output_model_path)
    output_metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics, indent=2))
    print(f"\nSaved model to: {output_model_path}")
    print(f"Saved metrics to: {output_metrics_path}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train zone demand model from occupancy snapshots.")
    parser.add_argument("--horizon-minutes", type=int, default=30, help="Forecast horizon in minutes.")
    parser.add_argument(
        "--output-model",
        type=Path,
        default=Path("models/zone_demand_model.joblib"),
        help="Output path for trained model.",
    )
    parser.add_argument(
        "--output-metrics",
        type=Path,
        default=Path("models/training_metrics.json"),
        help="Output path for training metrics JSON.",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    train_model(
        horizon_minutes=args.horizon_minutes,
        output_model_path=args.output_model,
        output_metrics_path=args.output_metrics,
    )
