from datetime import date

import pytest

from sentrascope_pipeline import cli, state


@pytest.fixture
def no_keys(monkeypatch):
    monkeypatch.delenv("NASA_FIRMS_MAP_KEY", raising=False)
    monkeypatch.delenv("OPENAQ_API_KEY", raising=False)


def test_default_window_ends_yesterday():
    assert cli.default_window("firms", date(2026, 11, 30)) == (date(2026, 11, 27), date(2026, 11, 29))
    assert cli.default_window("weather", date(2026, 11, 30)) == (date(2026, 11, 20), date(2026, 11, 29))


def test_sources_without_keys_are_skipped_not_failed(data_dir, no_keys, monkeypatch):
    calls = []

    def fake_weather(data_dir, start, end, key):
        calls.append((start, end, key))
        return {"rows": 24, "latest_data_date": end.isoformat()}

    monkeypatch.setitem(cli.INGESTERS, "weather", fake_weather)
    result = cli.run_ingest(data_dir, ["firms", "openaq", "weather"], None, None, today=date(2026, 11, 30))

    assert result["sources"]["firms"]["status"] == "skipped"
    assert result["sources"]["openaq"]["message"] == "OPENAQ_API_KEY is not set"
    assert result["sources"]["weather"]["status"] == "ok"
    assert calls == [(date(2026, 11, 20), date(2026, 11, 29), None)]
    assert (data_dir / "raw" / "firms" / "_empty.parquet").exists()
    assert cli.run_check(data_dir, today=date(2026, 11, 30)) == []


def test_a_failing_source_is_recorded_with_the_key_hidden(data_dir, monkeypatch):
    monkeypatch.setenv("NASA_FIRMS_MAP_KEY", "real-key-123")

    def broken(data_dir, start, end, key):
        raise RuntimeError(f"request to /api/area/csv/{key}/VIIRS failed")

    monkeypatch.setitem(cli.INGESTERS, "firms", broken)
    result = cli.run_ingest(data_dir, ["firms"], date(2026, 11, 1), date(2026, 11, 2))

    entry = result["sources"]["firms"]
    assert entry["status"] == "error"
    assert "real-key-123" not in entry["message"]
    assert "***" in entry["message"]
    assert cli.run_check(data_dir) == [f"firms: last run failed: {entry['message']}"]


def test_a_failed_run_keeps_the_last_good_freshness(data_dir, monkeypatch):
    monkeypatch.setitem(
        cli.INGESTERS, "weather", lambda data_dir, start, end, key: {"latest_data_date": "2026-11-25"}
    )
    cli.run_ingest(data_dir, ["weather"], date(2026, 11, 20), date(2026, 11, 25))

    def broken(*args):
        raise TimeoutError("slow")

    monkeypatch.setitem(cli.INGESTERS, "weather", broken)
    cli.run_ingest(data_dir, ["weather"], date(2026, 11, 20), date(2026, 11, 26))

    entry = state.load(data_dir)["sources"]["weather"]
    assert entry["status"] == "error"
    assert entry["latest_data_date"] == "2026-11-25"
    assert entry["last_success_at"] is not None


def test_check_flags_stale_data(data_dir):
    current = {"sources": {}}
    state.record(current, "firms", status="ok", now=cli.utc_now(), summary={"latest_data_date": "2026-11-20"})
    state.save(data_dir, current)
    assert cli.run_check(data_dir, today=date(2026, 11, 30)) == ["firms: newest data is from 2026-11-20"]
    assert cli.run_check(data_dir, today=date(2026, 11, 22)) == []


def test_cli_rejects_bad_arguments(capsys):
    with pytest.raises(SystemExit) as excinfo:
        cli.main(["ingest", "--start", "2026-11-01"])
    assert excinfo.value.code == 2
    with pytest.raises(SystemExit):
        cli.main(["ingest", "--sources", "firms,satellite-tv"])
    with pytest.raises(SystemExit):
        cli.main(["ingest", "--start", "2026-11-05", "--end", "2026-11-01"])
    assert "unknown source" in capsys.readouterr().err
