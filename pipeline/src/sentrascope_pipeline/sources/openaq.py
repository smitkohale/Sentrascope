"""CPCB monitoring-station data for Nagpur through the OpenAQ v3 API.

Needs a free API key (header X-API-Key); limits are 60 calls a minute and 2,000 an hour.
Stations are found with a bounding box (unambiguous lon/lat order) and only reference
monitors are kept (isMonitor = true), which excludes low-cost sensors. Values are hourly
means from /v3/sensors/{id}/hours.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc

from .. import config, schemas, storage
from ..http import Client
from . import parse_utc, to_float, to_int, to_str, utc_now

log = logging.getLogger(__name__)

BASE_URL = "https://api.openaq.org/v3"
PAGE_LIMIT = 1000


class OpenAQError(RuntimeError):
    pass


def parse_locations(
    results: list[dict], ingested_at: datetime, parameters: tuple[str, ...] = config.OPENAQ_PARAMETERS
) -> pa.Table:
    """One row per sensor of interest at each reference monitor."""
    rows = []
    for location in results:
        if not location.get("isMonitor"):
            continue
        coordinates = location.get("coordinates") or {}
        for sensor in location.get("sensors") or []:
            parameter = sensor.get("parameter") or {}
            name = (to_str(parameter.get("name")) or "").lower()
            if name not in parameters:
                continue
            rows.append(
                {
                    "location_id": to_int(location.get("id")),
                    "location_name": to_str(location.get("name")),
                    "locality": to_str(location.get("locality")),
                    "latitude": to_float(coordinates.get("latitude")),
                    "longitude": to_float(coordinates.get("longitude")),
                    "provider": to_str((location.get("provider") or {}).get("name")),
                    "is_monitor": True,
                    "sensor_id": to_int(sensor.get("id")),
                    "parameter": name,
                    "units": to_str(parameter.get("units")),
                    "datetime_first": parse_utc((location.get("datetimeFirst") or {}).get("utc")),
                    "datetime_last": parse_utc((location.get("datetimeLast") or {}).get("utc")),
                    "ingested_at": ingested_at,
                }
            )
    return pa.Table.from_pylist(rows, schema=schemas.OPENAQ_LOCATIONS)


def parse_hours(
    results: list[dict],
    *,
    location_id: int,
    sensor_id: int,
    parameter: str,
    units: str | None,
    ingested_at: datetime,
) -> pa.Table:
    rows = []
    for item in results:
        period = item.get("period") or {}
        hour_start = parse_utc((period.get("datetimeFrom") or {}).get("utc"))
        if hour_start is None:
            continue
        coverage = item.get("coverage") or {}
        rows.append(
            {
                "location_id": location_id,
                "sensor_id": sensor_id,
                "parameter": parameter,
                "units": to_str((item.get("parameter") or {}).get("units")) or units,
                "hour_start": hour_start,
                "hour_date": hour_start.date(),
                "value": to_float(item.get("value")),
                "observed_count": to_int(coverage.get("observedCount")),
                "expected_count": to_int(coverage.get("expectedCount")),
                "percent_complete": to_float(coverage.get("percentComplete")),
                "ingested_at": ingested_at,
            }
        )
    return pa.Table.from_pylist(rows, schema=schemas.OPENAQ_HOURS)


def _get_all_pages(client: Client, url: str, params: dict) -> list[dict]:
    results: list[dict] = []
    page = 1
    while True:
        response = client.get(url, params={**params, "limit": PAGE_LIMIT, "page": page})
        if response.status_code != 200:
            raise OpenAQError(
                f"{url.removeprefix(BASE_URL)}: HTTP {response.status_code} "
                f"{client.redact(response.text[:120])!r}"
            )
        batch = response.json().get("results") or []
        results.extend(batch)
        if len(batch) < PAGE_LIMIT:
            return results
        page += 1


def fetch_locations(client: Client, ingested_at: datetime) -> pa.Table:
    results = _get_all_pages(client, f"{BASE_URL}/locations", {"bbox": config.AIR_BBOX.as_csv()})
    return parse_locations(results, ingested_at)


def fetch_sensor_hours(
    client: Client, sensor: dict, first: date, last: date, ingested_at: datetime
) -> pa.Table:
    params = {
        "datetime_from": f"{first.isoformat()}T00:00:00Z",
        "datetime_to": f"{(last + timedelta(days=1)).isoformat()}T00:00:00Z",
    }
    results = _get_all_pages(client, f"{BASE_URL}/sensors/{sensor['sensor_id']}/hours", params)
    return parse_hours(
        results,
        location_id=sensor["location_id"],
        sensor_id=sensor["sensor_id"],
        parameter=sensor["parameter"],
        units=sensor["units"],
        ingested_at=ingested_at,
    )


def ingest(
    data_dir: Path,
    start: date,
    end: date,
    key: str,
    *,
    client: Client | None = None,
    now: datetime | None = None,
) -> dict:
    client = client or Client(secrets=(key,), headers={"X-API-Key": key}, min_interval=1.1)
    ingested_at = now or utc_now()

    locations = fetch_locations(client, ingested_at)
    storage.write_table(data_dir / "raw" / "openaq" / "locations" / "current.parquet", locations)
    if locations.num_rows == 0:
        raise OpenAQError("no reference monitors with PM data found in the Nagpur bounding box")
    sensors = locations.select(["location_id", "sensor_id", "parameter", "units"]).to_pylist()
    log.info(
        "OpenAQ: %d sensors at %d stations",
        len(sensors),
        len(set(locations.column("location_id").to_pylist())),
    )

    base = data_dir / "raw" / "openaq" / "hours"
    rows = 0
    latest: date | None = None
    for first, last in storage.months(start, end):
        tables = [fetch_sensor_hours(client, sensor, first, last, ingested_at) for sensor in sensors]
        combined = pa.concat_tables(tables) if tables else schemas.OPENAQ_HOURS.empty_table()
        rows += storage.write_days(
            base, combined, "hour_date", storage.date_range(first, last), schemas.OPENAQ_HOURS
        )
        with_values = combined.filter(pc.is_valid(combined["value"]))
        if with_values.num_rows:
            month_latest = pc.max(with_values["hour_date"]).as_py()
            latest = month_latest if latest is None else max(latest, month_latest)
        log.info("OpenAQ %s..%s: %d hourly values", first, last, combined.num_rows)

    return {
        "rows": rows,
        "stations": len(set(locations.column("location_id").to_pylist())),
        "sensors": len(sensors),
        "latest_data_date": latest.isoformat() if latest else None,
    }
