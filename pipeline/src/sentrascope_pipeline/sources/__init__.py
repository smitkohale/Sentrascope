"""One module per data source. Each has pure parse_* functions and an ingest() that writes Parquet."""

from __future__ import annotations

from datetime import UTC, datetime


def utc_now() -> datetime:
    """Current time as naive UTC, to the second (how timestamps are stored)."""
    return datetime.now(UTC).replace(tzinfo=None, microsecond=0)


def to_float(value) -> float | None:
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if number == number else None  # drop NaN


def to_int(value) -> int | None:
    number = to_float(value)
    return None if number is None else int(number)


def to_str(value) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def parse_utc(value: str | None) -> datetime | None:
    """ISO 8601 with Z or an offset -> naive UTC datetime."""
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(UTC).replace(tzinfo=None)
    return parsed
