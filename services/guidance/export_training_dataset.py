from __future__ import annotations

import argparse
import json
from pathlib import Path

from train import FEATURE_COLUMNS, _build_training_frame, _load_database_url, _load_snapshots


def _format_for_export(frame):
    export_columns = [
        "zone_id",
        "recorded_at",
        *FEATURE_COLUMNS,
        "target_occupancy_percent",
    ]
    available_columns = [c for c in export_columns if c in frame.columns]
    out = frame[available_columns].copy()
    if "recorded_at" in out.columns:
        out["recorded_at"] = out["recorded_at"].dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    return out


def export_dataset(horizon_minutes: int, output_csv: Path, limit: int | None) -> None:
    db_url = _load_database_url()
    raw = _load_snapshots(db_url)
    prepared = _build_training_frame(raw, horizon_minutes=horizon_minutes)
    prepared = prepared.sort_values(["zone_id", "recorded_at"]).reset_index(drop=True)

    if limit is not None and limit > 0:
        prepared = prepared.tail(limit).reset_index(drop=True)

    export = _format_for_export(prepared)
    output_csv.parent.mkdir(parents=True, exist_ok=True)
    export.to_csv(output_csv, index=False)

    summary = {
        "outputCsv": str(output_csv),
        "rows": int(len(export)),
        "horizonMinutes": int(horizon_minutes),
        "features": FEATURE_COLUMNS,
    }
    print(json.dumps(summary, indent=2))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Export real RL Parking training dataset from DB in model-ready CSV format."
    )
    parser.add_argument(
        "--horizon-minutes",
        type=int,
        default=30,
        help="Forecast horizon in minutes used for target_occupancy_percent.",
    )
    parser.add_argument(
        "--output-csv",
        type=Path,
        default=Path("data/rl_parking_model_training_dataset_real.csv"),
        help="CSV file to write.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional max number of latest rows to export.",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    export_dataset(
        horizon_minutes=args.horizon_minutes,
        output_csv=args.output_csv,
        limit=args.limit,
    )
