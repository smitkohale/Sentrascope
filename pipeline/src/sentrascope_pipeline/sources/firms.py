"""NASA FIRMS active-fire detections for the study area.

    /api/area/csv/{KEY}/{SOURCE}/{W,S,E,N}/{DAYS}/{DATE}

returns detections for DATE .. DATE+DAYS-1, with DAYS between 1 and 10. Standard
processing (SP) is the reprocessed archive and runs months behind; near real time (NRT)
covers recent dates. The data_availability endpoint says which dates each one covers,
and each date is fetched from SP when it can be, otherwise NRT.
"""

from __future__ import annotations

import csv
import io
import itertools
import logging
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

import pyarrow as pa

from .. import config, schemas, storage
from ..http import Client
from . import to_float, to_int, to_str, utc_now

log = logging.getLogger(__name__)

BASE_URL = "https://firms.modaps.eosdis.nasa.gov/api"


class FirmsError(RuntimeError):
    pass


@dataclass(frozen=True)
class Coverage:
    start: date
    end: date

    def covers(self, day: date) -> bool:
        return self.start <= day <= self.end


def parse_area_csv(text: str, source: str, ingested_at: datetime) -> pa.Table:
    first_line = text.lstrip().split("\n", 1)[0]
    if "latitude" not in first_line:
        # FIRMS reports problems (bad key, bad source, quota) as plain text, sometimes with HTTP 200.
        raise FirmsError(f"unexpected FIRMS response: {first_line[:120]!r}")

    rows = []
    for record in csv.DictReader(io.StringIO(text.strip())):
        lat, lon = to_float(record.get("latitude")), to_float(record.get("longitude"))
        acq_date = to_str(record.get("acq_date"))
        if lat is None or lon is None or acq_date is None:
            continue
        rows.append(
            {
                "source": source,
                "latitude": lat,
                "longitude": lon,
                "acq_date": date.fromisoformat(acq_date),
                "acq_time": (to_str(record.get("acq_time")) or "").zfill(4),
                "satellite": to_str(record.get("satellite")),
                "instrument": to_str(record.get("instrument")),
                "confidence": to_str(record.get("confidence")),
                "version": to_str(record.get("version")),
                # VIIRS names its brightness bands ti4/ti5; MODIS uses brightness/bright_t31.
                "bright_ti4": to_float(record.get("bright_ti4") or record.get("brightness")),
                "bright_ti5": to_float(record.get("bright_ti5") or record.get("bright_t31")),
                "frp": to_float(record.get("frp")),
                "daynight": to_str(record.get("daynight")),
                "scan": to_float(record.get("scan")),
                "track": to_float(record.get("track")),
                "fire_type": to_int(record.get("type")),
                "ingested_at": ingested_at,
            }
        )
    return pa.Table.from_pylist(rows, schema=schemas.FIRMS)


def parse_availability(text: str) -> dict[str, Coverage]:
    first_line = text.lstrip().split("\n", 1)[0]
    if "data_id" not in first_line:
        raise FirmsError(f"unexpected data_availability response: {first_line[:120]!r}")
    coverage = {}
    for record in csv.DictReader(io.StringIO(text.strip())):
        try:
            coverage[record["data_id"].strip()] = Coverage(
                date.fromisoformat(record["min_date"].strip()),
                date.fromisoformat(record["max_date"].strip()),
            )
        except (KeyError, ValueError, AttributeError):
            continue
    return coverage


def plan_requests(start: date, end: date, availability: dict[str, Coverage]) -> tuple[list, list[date]]:
    """Picks SP for each date it covers, else NRT; groups dates into requests of at most 10 days.

    Returns (requests, uncovered_dates), where each request is (source, first_day, last_day).
    """
    sp = availability.get(config.FIRMS_SP_SOURCE)
    nrt = availability.get(config.FIRMS_NRT_SOURCE)

    def pick(day: date) -> str | None:
        if sp and sp.covers(day):
            return config.FIRMS_SP_SOURCE
        if nrt and nrt.covers(day):
            return config.FIRMS_NRT_SOURCE
        return None

    assigned = [(day, pick(day)) for day in storage.date_range(start, end)]
    uncovered = [day for day, source in assigned if source is None]
    requests = []
    for source, group in itertools.groupby(assigned, key=lambda pair: pair[1]):
        if source is None:
            continue
        days = [day for day, _ in group]
        for first, last in storage.chunks(days[0], days[-1], config.FIRMS_MAX_DAYS_PER_REQUEST):
            requests.append((source, first, last))
    return requests, uncovered


def fetch_availability(client: Client, key: str) -> dict[str, Coverage]:
    response = client.get(f"{BASE_URL}/data_availability/csv/{key}/all")
    if response.status_code != 200:
        raise FirmsError(f"data_availability returned HTTP {response.status_code}")
    return parse_availability(response.text)


def ingest(
    data_dir: Path,
    start: date,
    end: date,
    key: str,
    *,
    client: Client | None = None,
    now: datetime | None = None,
) -> dict:
    client = client or Client(secrets=(key,), min_interval=1.0)
    ingested_at = now or utc_now()
    base = data_dir / "raw" / "firms"

    availability = fetch_availability(client, key)
    requests, uncovered = plan_requests(start, end, availability)
    if uncovered:
        log.warning(
            "FIRMS has no %s/%s data for %d day(s), e.g. %s",
            config.FIRMS_SP_SOURCE,
            config.FIRMS_NRT_SOURCE,
            len(uncovered),
            uncovered[0],
        )

    rows = days = 0
    latest: date | None = None
    for source, first, last in requests:
        n_days = (last - first).days + 1
        url = f"{BASE_URL}/area/csv/{key}/{source}/{config.FIRE_BBOX.as_csv()}/{n_days}/{first.isoformat()}"
        response = client.get(url)
        if response.status_code != 200:
            raise FirmsError(
                f"{source} {first}: HTTP {response.status_code} {client.redact(response.text[:120])!r}"
            )
        table = parse_area_csv(response.text, source, ingested_at)
        written = storage.write_days(
            base / source, table, "acq_date", storage.date_range(first, last), schemas.FIRMS
        )
        log.info("FIRMS %s %s..%s: %d detections", source, first, last, written)
        rows += written
        days += n_days
        latest = last if latest is None else max(latest, last)

    return {
        "rows": rows,
        "days": days,
        "uncovered_days": len(uncovered),
        "latest_data_date": latest.isoformat() if latest else None,
    }
