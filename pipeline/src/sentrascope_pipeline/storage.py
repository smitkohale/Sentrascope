"""The raw data lake: one Parquet file per source per day.

Layout under the data directory:

    raw/firms/<SOURCE>/<YYYY>/<YYYY-MM-DD>.parquet   (UTC date of the satellite pass)
    raw/openaq/locations/current.parquet             (stations and sensors, replaced each run)
    raw/openaq/hours/<YYYY>/<YYYY-MM-DD>.parquet     (UTC date of the hour)
    raw/weather/<YYYY>/<YYYY-MM-DD>.parquet          (Asia/Kolkata date)

Writing a day replaces that day's file, so re-running any range is safe. A file with
zero rows means "fetched, nothing there"; a missing file means "not fetched".
"""

from __future__ import annotations

import os
from collections.abc import Iterable
from datetime import date, timedelta
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

PLACEHOLDER = "_empty.parquet"


def day_path(base: Path, day: date) -> Path:
    return base / f"{day:%Y}" / f"{day:%Y-%m-%d}.parquet"


def write_table(path: Path, table: pa.Table) -> None:
    """Writes atomically so an interrupted run never leaves a half-written file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    pq.write_table(table, tmp, compression="zstd")
    os.replace(tmp, path)


def write_days(base: Path, table: pa.Table, day_column: str, days: Iterable[date], schema: pa.Schema) -> int:
    """Writes one file per day in `days`; a day with no rows gets an empty file. Returns rows written."""
    table = table.cast(schema)
    total = 0
    for day in days:
        rows = table.filter(pc.equal(table[day_column], pa.scalar(day, pa.date32())))
        write_table(day_path(base, day), rows)
        total += rows.num_rows
    return total


def ensure_placeholder(base: Path, schema: pa.Schema) -> None:
    """dbt reads each source with a glob; one zero-row file keeps that glob from coming up empty."""
    path = base / PLACEHOLDER
    if not path.exists():
        write_table(path, schema.empty_table())


def date_range(start: date, end: date) -> list[date]:
    if end < start:
        return []
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


def chunks(start: date, end: date, size_days: int) -> list[tuple[date, date]]:
    """Splits [start, end] into consecutive inclusive ranges of at most size_days."""
    out = []
    cursor = start
    while cursor <= end:
        stop = min(cursor + timedelta(days=size_days - 1), end)
        out.append((cursor, stop))
        cursor = stop + timedelta(days=1)
    return out


def months(start: date, end: date) -> list[tuple[date, date]]:
    """Splits [start, end] at calendar-month boundaries."""
    out = []
    cursor = start
    while cursor <= end:
        next_month = date(cursor.year + (cursor.month == 12), cursor.month % 12 + 1, 1)
        stop = min(next_month - timedelta(days=1), end)
        out.append((cursor, stop))
        cursor = stop + timedelta(days=1)
    return out
