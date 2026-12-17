"""A short Markdown summary of a pipeline run, for the GitHub Actions job page."""

from __future__ import annotations

import csv
from pathlib import Path

from . import state

DAILY_COLUMNS = [
    ("date_ist", "Date"),
    ("pm25_mean_ugm3", "PM2.5 µg/m³"),
    ("pm25_stations", "Stations"),
    ("temperature_mean_c", "Temp °C"),
    ("wind_from_deg", "Wind from °"),
    ("boundary_layer_height_mean_m", "Mixing layer m"),
    ("fires_0_100km", "Fires 0–100 km"),
    ("fires_100_300km", "100–300 km"),
    ("fires_300_500km", "300–500 km"),
    ("fires_upwind_500km", "Upwind"),
]


def _cell(value) -> str:
    if value is None or value == "":
        return "–"
    return str(value).replace("|", "\\|").replace("\n", " ")


def _table(headers: list[str], rows: list[list]) -> list[str]:
    lines = ["| " + " | ".join(headers) + " |", "|" + "---|" * len(headers)]
    lines += ["| " + " | ".join(_cell(v) for v in row) + " |" for row in rows]
    return lines


def summarize(data_dir: Path, days: int = 7) -> str:
    lines = ["## SentraScope pipeline", ""]
    sources = state.load(data_dir)["sources"]
    if sources:
        rows = []
        for name, entry in sorted(sources.items()):
            run = entry.get("last_run") or {}
            rows.append(
                [
                    name,
                    entry.get("status"),
                    entry.get("latest_data_date"),
                    run.get("rows"),
                    entry.get("message"),
                ]
            )
        lines += _table(["Source", "Status", "Newest data", "Rows written", "Note"], rows)
    else:
        lines.append("No run recorded yet.")

    daily_path = data_dir / "exports" / "nagpur_daily.csv"
    if daily_path.exists():
        with open(daily_path, newline="", encoding="utf-8") as f:
            daily = list(csv.DictReader(f))
        recent = daily[-days:]
        lines += ["", f"### Last {len(recent)} days of `nagpur_daily.csv` ({len(daily)} rows in total)", ""]
        lines += _table(
            [label for _, label in DAILY_COLUMNS],
            [[row.get(key) for key, _ in DAILY_COLUMNS] for row in recent],
        )
        lines += ["", "– means unknown (not fetched yet, or not enough valid data), never zero."]
    return "\n".join(lines) + "\n"
