"""Builds the warehouse with dbt and writes exports/ from it.

exports/ holds what the website and the analysis read: nagpur_daily.csv and .json (one
row per IST date), air_stations.json, and status.json (last run and freshness per source).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from . import __version__, state
from .sources import utc_now

CREDITS = [
    "Fires: NASA FIRMS, VIIRS on NOAA-20 (NASA ESDIS).",
    "Air quality: CPCB continuous monitoring stations, via OpenAQ.",
    "Weather: Open-Meteo historical weather API (ERA5, Copernicus Climate Change Service), CC BY 4.0.",
]


def _sql_path(path: Path) -> str:
    text = path.resolve().as_posix()
    if "'" in text:
        raise ValueError(f"paths with quotes aren't supported: {text}")
    return f"'{text}'"


def run_transform(
    data_dir: Path,
    warehouse: Path,
    project_dir: Path,
    *,
    target_dir: Path | None = None,
    select: str | None = None,
) -> bool:
    """Runs `dbt build` (models, data tests and unit tests). Returns True on success.

    dbt runs in a child process: dbt-duckdb keeps the database open for the life of the
    process, and the export step needs to open it afterwards.
    """
    data_path = data_dir.resolve().as_posix()
    if "'" in data_path:
        raise ValueError(f"paths with quotes aren't supported: {data_path}")
    env = {
        **os.environ,
        "SENTRASCOPE_DATA_DIR": data_path,
        "SENTRASCOPE_WAREHOUSE": warehouse.resolve().as_posix(),
    }

    args = ["build", "--project-dir", str(project_dir), "--profiles-dir", str(project_dir)]
    if target_dir is not None:
        args += ["--target-path", str(target_dir / "target"), "--log-path", str(target_dir / "logs")]
    if select:
        args += ["--select", select]
    command = [sys.executable, "-c", "from dbt.cli.main import cli; cli()", *args]
    return subprocess.run(command, env=env, check=False).returncode == 0


def run_export(data_dir: Path, warehouse: Path) -> dict:
    import duckdb

    out = data_dir / "exports"
    out.mkdir(parents=True, exist_ok=True)
    daily = "select * from main.fct_nagpur_daily order by date_ist"
    stations = "select * from main.dim_air_stations order by location_id"

    con = duckdb.connect(str(warehouse), read_only=True)
    try:
        con.execute(f"copy ({daily}) to {_sql_path(out / 'nagpur_daily.csv')} (header, delimiter ',')")
        con.execute(f"copy ({daily}) to {_sql_path(out / 'nagpur_daily.json')} (format json, array true)")
        con.execute(f"copy ({stations}) to {_sql_path(out / 'air_stations.json')} (format json, array true)")
        rows, first, last, pm25_days, fire_days, weather_days = con.execute(
            """
            select count(*), min(date_ist), max(date_ist), count(pm25_mean_ugm3),
                   count(*) filter (where fires_known), count(temperature_mean_c)
            from main.fct_nagpur_daily
            """
        ).fetchone()
        station_count = con.execute("select count(*) from main.dim_air_stations").fetchone()[0]
    finally:
        con.close()

    sources = {
        name: {
            k: entry.get(k)
            for k in ("status", "message", "latest_data_date", "last_success_at", "finished_at")
        }
        for name, entry in sorted(state.load(data_dir)["sources"].items())
    }
    status = {
        "generated_at": utc_now().isoformat() + "Z",
        "pipeline_version": __version__,
        "sources": sources,
        "nagpur_daily": {
            "rows": rows,
            "first_date": first.isoformat() if first else None,
            "last_date": last.isoformat() if last else None,
            "days_with_pm25": pm25_days,
            "days_with_weather": weather_days,
            "days_with_fire_counts": fire_days,
        },
        "air_stations": station_count,
        "credits": CREDITS,
    }
    (out / "status.json").write_text(json.dumps(status, indent=2) + "\n")
    return status
