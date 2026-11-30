"""Hourly weather at Nagpur from Open-Meteo's historical API (ERA5-based reanalysis).

No key is needed for non-commercial use. ERA5 runs about five days behind, so the most
recent days can come back empty or model-filled; daily runs re-fetch the last 10 days so
those values settle. Times are requested in Asia/Kolkata.
"""

from __future__ import annotations

import logging
from datetime import date, datetime
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc

from .. import config, schemas, storage
from ..http import Client
from . import to_float, utc_now

log = logging.getLogger(__name__)

BASE_URL = "https://archive-api.open-meteo.com/v1/archive"
MAX_DAYS_PER_REQUEST = 366


class WeatherError(RuntimeError):
    pass


def parse_archive(payload: dict, ingested_at: datetime) -> pa.Table:
    if payload.get("error"):
        raise WeatherError(f"Open-Meteo: {payload.get('reason', 'unknown error')}")
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    missing = [v for v in config.WEATHER_HOURLY_VARIABLES if v not in hourly]
    if missing:
        raise WeatherError(f"Open-Meteo response is missing {', '.join(missing)}")

    rows = []
    for i, stamp in enumerate(times):
        local = datetime.fromisoformat(stamp)
        row = {
            "time_local": local,
            "date_local": local.date(),
            "ingested_at": ingested_at,
            "latitude": to_float(payload.get("latitude")),
            "longitude": to_float(payload.get("longitude")),
        }
        for variable in config.WEATHER_HOURLY_VARIABLES:
            values = hourly[variable]
            row[variable] = to_float(values[i]) if i < len(values) else None
        rows.append(row)
    return pa.Table.from_pylist(rows, schema=schemas.WEATHER_HOURLY)


def ingest(
    data_dir: Path,
    start: date,
    end: date,
    key: str | None = None,
    *,
    client: Client | None = None,
    now: datetime | None = None,
) -> dict:
    client = client or Client(min_interval=0.5)
    ingested_at = now or utc_now()
    base = data_dir / "raw" / "weather"

    rows = 0
    latest: date | None = None
    for first, last in storage.chunks(start, end, MAX_DAYS_PER_REQUEST):
        params = {
            "latitude": config.NAGPUR_LAT,
            "longitude": config.NAGPUR_LON,
            "start_date": first.isoformat(),
            "end_date": last.isoformat(),
            "hourly": ",".join(config.WEATHER_HOURLY_VARIABLES),
            "timezone": config.TIMEZONE,
            "wind_speed_unit": "ms",
        }
        response = client.get(BASE_URL, params=params)
        try:
            payload = response.json()
        except ValueError as exc:
            raise WeatherError(f"Open-Meteo returned non-JSON (HTTP {response.status_code})") from exc
        if response.status_code != 200:
            raise WeatherError(f"Open-Meteo HTTP {response.status_code}: {payload.get('reason', '')}")
        table = parse_archive(payload, ingested_at)
        rows += storage.write_days(
            base, table, "date_local", storage.date_range(first, last), schemas.WEATHER_HOURLY
        )
        observed = table.filter(pc.is_valid(table["temperature_2m"]))
        if observed.num_rows:
            chunk_latest = pc.max(observed["date_local"]).as_py()
            latest = chunk_latest if latest is None else max(latest, chunk_latest)
        log.info("Weather %s..%s: %d hours", first, last, table.num_rows)

    return {"rows": rows, "latest_data_date": latest.isoformat() if latest else None}
