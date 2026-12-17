from datetime import date

import pyarrow as pa
import pyarrow.parquet as pq

from sentrascope_pipeline import schemas, storage


def test_date_range_is_inclusive_and_empty_when_reversed():
    assert storage.date_range(date(2026, 2, 27), date(2026, 3, 1)) == [
        date(2026, 2, 27),
        date(2026, 2, 28),
        date(2026, 3, 1),
    ]
    assert storage.date_range(date(2026, 3, 2), date(2026, 3, 1)) == []


def test_chunks_cover_the_range_without_overlap():
    parts = storage.chunks(date(2026, 1, 1), date(2026, 1, 25), 10)
    assert parts == [
        (date(2026, 1, 1), date(2026, 1, 10)),
        (date(2026, 1, 11), date(2026, 1, 20)),
        (date(2026, 1, 21), date(2026, 1, 25)),
    ]


def test_months_split_at_month_ends_including_december():
    assert storage.months(date(2025, 12, 20), date(2026, 2, 3)) == [
        (date(2025, 12, 20), date(2025, 12, 31)),
        (date(2026, 1, 1), date(2026, 1, 31)),
        (date(2026, 2, 1), date(2026, 2, 3)),
    ]


def weather_rows(*pairs):
    """A WEATHER_HOURLY table from (date_local, temperature_2m) pairs; other columns are null."""
    return pa.Table.from_pylist(
        [{"date_local": d, "temperature_2m": t} for d, t in pairs], schema=schemas.WEATHER_HOURLY
    )


def test_write_days_writes_one_file_per_day_including_empty_days(tmp_path):
    table = weather_rows((date(2026, 1, 1), 20.0), (date(2026, 1, 1), 21.0), (date(2026, 1, 3), 22.0))
    days = storage.date_range(date(2026, 1, 1), date(2026, 1, 3))

    assert storage.write_days(tmp_path, table, "date_local", days, schemas.WEATHER_HOURLY) == 3
    assert pq.read_table(storage.day_path(tmp_path, date(2026, 1, 1))).num_rows == 2
    empty = pq.read_table(storage.day_path(tmp_path, date(2026, 1, 2)))
    assert empty.num_rows == 0
    assert empty.schema.equals(schemas.WEATHER_HOURLY)
    assert storage.day_path(tmp_path, date(2026, 1, 3)) == tmp_path / "2026" / "2026-01-03.parquet"


def test_rewriting_a_day_replaces_it(tmp_path):
    day = date(2026, 1, 1)
    storage.write_days(tmp_path, weather_rows(*[(day, 1.0)] * 3), "date_local", [day], schemas.WEATHER_HOURLY)
    storage.write_days(tmp_path, weather_rows((day, 2.0)), "date_local", [day], schemas.WEATHER_HOURLY)
    assert pq.read_table(storage.day_path(tmp_path, day)).column("temperature_2m").to_pylist() == [2.0]
    assert not list(tmp_path.rglob("*.tmp"))


def test_placeholder_is_created_once(tmp_path):
    storage.ensure_placeholder(tmp_path, schemas.FIRMS)
    path = tmp_path / storage.PLACEHOLDER
    mtime = path.stat().st_mtime_ns
    storage.ensure_placeholder(tmp_path, schemas.FIRMS)
    assert path.stat().st_mtime_ns == mtime
    assert pq.read_table(path).num_rows == 0
