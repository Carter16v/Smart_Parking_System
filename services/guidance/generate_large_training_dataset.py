from __future__ import annotations

import argparse
import csv
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path


def generate_rows(total_rows: int):
    zones = [
        ("zone_a1", 50, 0.0200),
        ("zone_b2", 60, 0.0150),
        ("zone_c3", 40, 0.0100),
        ("zone_d4", 80, 0.0180),
        ("zone_e5", 35, 0.0120),
    ]
    start = datetime(2026, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
    interval_minutes = 30
    rows_per_zone = max(1, total_rows // len(zones))
    generated = 0

    for zone_index, (zone_id, capacity, base_rate) in enumerate(zones):
        previous_occ = None
        for i in range(rows_per_zone):
            if generated >= total_rows:
                return
            timestamp = start + timedelta(minutes=i * interval_minutes)
            occ_raw = 45 + 28 * math.sin((i / 24.0) + (zone_index * 0.7)) + 12 * math.cos(i / 8.0)
            occupancy_percent = max(0.0, min(100.0, occ_raw))
            if previous_occ is None:
                trend_net = 0
            else:
                trend_net = int(round(((occupancy_percent - previous_occ) / 100.0) * capacity))
            previous_occ = occupancy_percent
            active_sessions = int(max(0, min(capacity, round((occupancy_percent / 100.0) * capacity))))
            flow_ratio = min(1.0, abs(trend_net) / capacity if capacity else 0.0)
            traffic_index = max(0.0, min(100.0, occupancy_percent * 0.65 + flow_ratio * 35.0))
            future_occ = occupancy_percent + 6 * math.sin((i + 2) / 9.0) + 2 * math.cos((i + 3) / 5.0)
            target_occupancy_percent = max(0.0, min(100.0, future_occ))

            yield [
                zone_id,
                timestamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
                round(occupancy_percent, 2),
                round(traffic_index, 2),
                trend_net,
                active_sessions,
                capacity,
                round(base_rate, 4),
                round(target_occupancy_percent, 2),
            ]
            generated += 1


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate a large synthetic training dataset for RL Parking.")
    parser.add_argument(
        "--rows",
        type=int,
        default=6000,
        help="Total rows to generate.",
    )
    parser.add_argument(
        "--output-csv",
        type=Path,
        default=Path("data/rl_parking_model_training_dataset_large.csv"),
        help="CSV output path.",
    )
    args = parser.parse_args()

    args.output_csv.parent.mkdir(parents=True, exist_ok=True)
    with args.output_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "zone_id",
                "recorded_at",
                "occupancy_percent",
                "traffic_index",
                "trend_net",
                "active_sessions",
                "capacity",
                "base_rate_per_min",
                "target_occupancy_percent",
            ]
        )
        for row in generate_rows(args.rows):
            writer.writerow(row)

    print(f"Generated {args.rows} rows at {args.output_csv}")


if __name__ == "__main__":
    main()
