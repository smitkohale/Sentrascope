"""Command line: `sentrascope ingest | transform | export | check | summary`."""

from __future__ import annotations

import argparse
import logging
import sys
from datetime import date, timedelta
from pathlib import Path

from . import config, layout, state
from .sources import firms, openaq, utc_now, weather

log = logging.getLogger("sentrascope")

INGESTERS = {"firms": firms.ingest, "openaq": openaq.ingest, "weather": weather.ingest}


def _date(text: str) -> date:
    try:
        return date.fromisoformat(text)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"not a YYYY-MM-DD date: {text!r}") from exc


def _sources(text: str) -> list[str]:
    names = [s.strip() for s in text.split(",") if s.strip()]
    unknown = sorted(set(names) - set(config.SOURCES))
    if unknown:
        raise argparse.ArgumentTypeError(f"unknown source(s): {', '.join(unknown)}")
    return names


def default_window(source: str, today: date) -> tuple[date, date]:
    """Daily runs cover the trailing lookback days, ending yesterday (UTC), the last complete day."""
    end = today - timedelta(days=1)
    return end - timedelta(days=config.DAILY_LOOKBACK_DAYS[source] - 1), end


def _redact(text: str) -> str:
    for source in config.SOURCES:
        key = config.api_key(source)
        if key:
            text = text.replace(key, "***")
    return text


def run_ingest(
    data_dir: Path, sources: list[str], start: date | None, end: date | None, today: date | None = None
) -> dict:
    today = today or utc_now().date()
    data_dir.mkdir(parents=True, exist_ok=True)
    layout.ensure(data_dir)
    current = state.load(data_dir)

    for source in sources:
        first, last = (start, end) if start and end else default_window(source, today)
        key_name = config.KEY_ENV[source]
        key = config.api_key(source)
        if key_name and not key:
            log.warning("%s: skipped, %s is not set", source, key_name)
            state.record(current, source, status="skipped", now=utc_now(), message=f"{key_name} is not set")
            continue
        log.info("%s: fetching %s..%s", source, first, last)
        try:
            summary = INGESTERS[source](data_dir, first, last, key)
        except Exception as exc:  # recorded, not raised: the other sources should still run
            message = _redact(f"{type(exc).__name__}: {exc}")
            log.error("%s: failed: %s", source, message)
            state.record(current, source, status="error", now=utc_now(), message=message)
        else:
            summary.update(start=first.isoformat(), end=last.isoformat())
            state.record(current, source, status="ok", now=utc_now(), summary=summary)

    state.save(data_dir, current)
    return current


def run_check(data_dir: Path, today: date | None = None) -> list[str]:
    """Problems that should fail the scheduled run: errors and stale data."""
    today = today or utc_now().date()
    problems = []
    for source, entry in sorted(state.load(data_dir)["sources"].items()):
        if entry["status"] == "error":
            problems.append(f"{source}: last run failed: {entry['message']}")
        elif entry["status"] == "ok":
            latest = entry.get("latest_data_date")
            if latest is None:
                problems.append(f"{source}: no data yet")
            elif (today - date.fromisoformat(latest)).days > config.MAX_AGE_DAYS[source]:
                problems.append(f"{source}: newest data is from {latest}")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="sentrascope", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p_ingest = sub.add_parser("ingest", help="fetch raw data into the data directory")
    p_ingest.add_argument("--data-dir", type=Path, default=Path("data"))
    p_ingest.add_argument("--start", type=_date, help="first day (default: trailing window ending yesterday)")
    p_ingest.add_argument("--end", type=_date, help="last day (requires --start)")
    p_ingest.add_argument(
        "--sources", type=_sources, default=list(config.SOURCES), help="comma-separated: firms,openaq,weather"
    )

    p_transform = sub.add_parser("transform", help="build the DuckDB warehouse with dbt (models and tests)")
    p_transform.add_argument("--data-dir", type=Path, default=Path("data"))
    p_transform.add_argument("--warehouse", type=Path, default=Path("warehouse.duckdb"))
    p_transform.add_argument(
        "--project-dir",
        type=Path,
        default=Path("transform"),
        help="the dbt project (default: ./transform, run from the repo root)",
    )

    p_export = sub.add_parser("export", help="write exports/ from the dbt warehouse")
    p_export.add_argument("--data-dir", type=Path, default=Path("data"))
    p_export.add_argument("--warehouse", type=Path, default=Path("warehouse.duckdb"))

    p_check = sub.add_parser("check", help="exit 1 if a source failed or its data is stale")
    p_check.add_argument("--data-dir", type=Path, default=Path("data"))

    p_summary = sub.add_parser("summary", help="print a Markdown summary of the last run")
    p_summary.add_argument("--data-dir", type=Path, default=Path("data"))

    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    if args.command == "ingest":
        if bool(args.start) != bool(args.end):
            parser.error("--start and --end go together")
        if args.start and args.end < args.start:
            parser.error("--end is before --start")
        run_ingest(args.data_dir, args.sources, args.start, args.end)
        return 0

    if args.command == "transform":
        from .export import run_transform

        if not (args.project_dir / "dbt_project.yml").exists():
            parser.error(
                f"no dbt project at {args.project_dir}; run from the repo root or pass --project-dir"
            )
        return 0 if run_transform(args.data_dir, args.warehouse, args.project_dir) else 1

    if args.command == "export":
        from .export import run_export

        if not args.warehouse.exists():
            parser.error(f"{args.warehouse} doesn't exist; run `sentrascope transform` first")
        run_export(args.data_dir, args.warehouse)
        return 0

    if args.command == "summary":
        from .report import summarize

        print(summarize(args.data_dir), end="")
        return 0

    problems = run_check(args.data_dir)
    for problem in problems:
        print(f"PROBLEM {problem}")
    if not problems:
        print("OK: every configured source succeeded and is fresh")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
