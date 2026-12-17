"""Per-source run state, kept as JSON in the data directory (state/ingest.json).

It is what status.json and `sentrascope check` report from: whether the last run of each
source succeeded, was skipped (no API key) or failed, and how fresh its data is.
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

STATE_FILE = Path("state") / "ingest.json"


def load(data_dir: Path) -> dict:
    path = data_dir / STATE_FILE
    if not path.exists():
        return {"sources": {}}
    return json.loads(path.read_text())


def save(data_dir: Path, state: dict) -> None:
    path = data_dir / STATE_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state, indent=2, sort_keys=True) + "\n")


def record(
    state: dict,
    source: str,
    *,
    status: str,
    now: datetime,
    message: str | None = None,
    summary: dict | None = None,
) -> None:
    previous = state["sources"].get(source, {})
    entry = {
        "status": status,  # ok | skipped | error
        "message": message,
        "finished_at": now.isoformat() + "Z",
        # Keep the last good values when a run fails, so freshness stays truthful.
        "last_success_at": previous.get("last_success_at"),
        "latest_data_date": previous.get("latest_data_date"),
        "last_run": summary or {},
    }
    if status == "ok":
        entry["last_success_at"] = entry["finished_at"]
        latest = (summary or {}).get("latest_data_date")
        if latest and (entry["latest_data_date"] is None or latest > entry["latest_data_date"]):
            entry["latest_data_date"] = latest
    state["sources"][source] = entry
