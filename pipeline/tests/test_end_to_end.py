"""Runs ingest -> dbt build -> export on generated data and checks the numbers by hand.

The data comes from tests/fake_apis.py, which documents what was planted and why the
expected values below follow from it.
"""

import csv
import json
from datetime import date
from functools import partial

import pytest

from sentrascope_pipeline import cli, config
from sentrascope_pipeline.export import run_export, run_transform
from sentrascope_pipeline.report import summarize
from sentrascope_pipeline.sources import firms, openaq, weather
from tests import fake_apis
from tests.helpers import REPO_ROOT, FakeClient

pytestmark = pytest.mark.integration


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    """Runs the pipeline once for the whole module: (data_dir, ingest_state, status, daily rows by date)."""
    root = tmp_path_factory.mktemp("e2e")
    data_dir = root / "data"
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("NASA_FIRMS_MAP_KEY", fake_apis.FIRMS_KEY)
        mp.setenv("OPENAQ_API_KEY", fake_apis.OPENAQ_KEY)
        for name, module, handler in [
            ("firms", firms, fake_apis.firms),
            ("openaq", openaq, fake_apis.openaq),
            ("weather", weather, fake_apis.weather),
        ]:
            mp.setitem(cli.INGESTERS, name, partial(module.ingest, client=FakeClient(handler)))
        ingest_state = cli.run_ingest(data_dir, list(config.SOURCES), date(2026, 10, 28), date(2026, 11, 3))

    warehouse = root / "warehouse.duckdb"
    assert run_transform(data_dir, warehouse, REPO_ROOT / "transform", target_dir=root / "dbt"), (
        "dbt build failed; see the log above"
    )
    status = run_export(data_dir, warehouse)
    with open(data_dir / "exports" / "nagpur_daily.csv", newline="") as f:
        daily = {row["date_ist"]: row for row in csv.DictReader(f)}
    return data_dir, ingest_state, status, daily


def test_every_source_succeeds(built):
    _, ingest_state, _, _ = built
    assert {name: entry["status"] for name, entry in ingest_state["sources"].items()} == {
        "firms": "ok",
        "openaq": "ok",
        "weather": "ok",
    }


def test_one_row_per_ist_date_with_no_gaps(built):
    _, _, status, daily = built
    assert list(daily) == [
        f"2026-{d}" for d in ["10-28", "10-29", "10-30", "10-31", "11-01", "11-02", "11-03", "11-04"]
    ]
    assert status["nagpur_daily"]["rows"] == 8


def test_fires_are_assigned_to_ist_dates_and_counted_by_band(built):
    _, _, _, daily = built
    day = daily["2026-10-30"]
    assert day["fires_known"] == "true"
    # The north fire was detected at 20:06 UTC on 29 Oct, which is already 30 Oct in India.
    assert (day["fires_0_100km"], day["fires_100_300km"], day["fires_300_500km"]) == ("1", "2", "0")
    assert (day["fires_upwind_500km"], day["fires_downwind_500km"]) == ("1", "1")  # east and west fires
    assert float(day["frp_sum_500km_mw"]) == 9.0  # 4 + 3 + 2 MW; the low-confidence fire is left out
    assert daily["2026-10-29"]["fires_0_100km"] == "0"


def test_fire_counts_are_null_when_not_fully_fetched(built):
    _, _, _, daily = built
    # IST 28 Oct starts at 18:30 UTC on 27 Oct, which was never fetched.
    assert daily["2026-10-28"]["fires_known"] == "false"
    assert daily["2026-10-28"]["fires_0_100km"] == ""


def test_station_days_follow_the_16_hour_rule(built):
    _, _, _, daily = built
    assert daily["2026-10-30"]["pm25_stations"] == "2"
    assert daily["2026-10-31"]["pm25_stations"] == "1"  # station B had 12 valid hours
    assert 40 <= float(daily["2026-10-31"]["pm25_mean_ugm3"]) <= 44  # so this is station A alone
    assert daily["2026-11-04"]["pm25_mean_ugm3"] == ""  # only 5 hours of 4 Nov were fetched
    assert daily["2026-10-30"]["pm10_stations"] == "1"


def test_weather_is_daily_and_null_where_missing(built):
    _, _, _, daily = built
    assert float(daily["2026-10-30"]["wind_from_deg"]) == 90.0
    assert float(daily["2026-10-30"]["wind_steadiness"]) == 1.0
    # 8 hours at 300 m and 16 at 1200 m
    assert float(daily["2026-10-30"]["boundary_layer_height_mean_m"]) == 900.0
    assert float(daily["2026-10-30"]["boundary_layer_height_max_m"]) == 1200.0
    assert float(daily["2026-10-30"]["cloud_cover_mean_pct"]) == 20.0
    assert daily["2026-11-04"]["temperature_mean_c"] == ""


def test_exports_and_status(built):
    data_dir, _, status, _ = built
    stations = json.loads((data_dir / "exports" / "air_stations.json").read_text())
    assert [s["station_name"] for s in stations] == [
        "Station A, Nagpur (fixture)",
        "Station B, Nagpur (fixture)",
    ]
    assert stations[0]["parameters"] == "pm10,pm25"
    assert len(json.loads((data_dir / "exports" / "nagpur_daily.json").read_text())) == 8
    assert status["sources"]["firms"]["latest_data_date"] == "2026-11-03"
    assert status["air_stations"] == 2
    assert cli.run_check(data_dir, today=date(2026, 11, 4)) == []


def test_summary_shows_sources_and_recent_days(built):
    data_dir, _, _, _ = built
    text = summarize(data_dir, days=3)
    assert "| firms | ok | 2026-11-03 |" in text
    assert "Last 3 days of `nagpur_daily.csv` (8 rows in total)" in text
    assert "| 2026-11-04 |" in text and "| 2026-11-01 |" not in text
