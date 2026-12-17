from datetime import date

import pyarrow.parquet as pq
import pytest

from sentrascope_pipeline import storage
from sentrascope_pipeline.sources import firms
from tests.helpers import NOW, FakeClient, FakeResponse, fixture_text

KEY = "firms-test-key"


def test_parses_nrt_csv_and_pads_times():
    table = firms.parse_area_csv(fixture_text("firms_area_nrt.csv"), "VIIRS_NOAA20_NRT", NOW)
    rows = table.to_pylist()
    assert len(rows) == 3
    assert rows[0]["acq_date"] == date(2026, 11, 20)
    assert rows[0]["frp"] == pytest.approx(4.12)
    assert rows[0]["fire_type"] is None  # NRT files have no type column
    assert rows[2]["acq_time"] == "0456"
    assert {r["source"] for r in rows} == {"VIIRS_NOAA20_NRT"}


def test_parses_sp_type_column():
    rows = firms.parse_area_csv(fixture_text("firms_area_sp.csv"), "VIIRS_NOAA20_SP", NOW).to_pylist()
    assert [r["fire_type"] for r in rows] == [0, 2]


def test_header_only_response_means_no_fires():
    header = fixture_text("firms_area_nrt.csv").splitlines()[0]
    assert firms.parse_area_csv(header + "\n", "VIIRS_NOAA20_NRT", NOW).num_rows == 0


@pytest.mark.parametrize("body", ["Invalid MAP_KEY.", "", "<html>Service unavailable</html>"])
def test_error_text_is_not_mistaken_for_an_empty_day(body):
    with pytest.raises(firms.FirmsError):
        firms.parse_area_csv(body, "VIIRS_NOAA20_NRT", NOW)


def test_parses_availability():
    coverage = firms.parse_availability(fixture_text("firms_availability.csv"))
    assert coverage["VIIRS_NOAA20_SP"] == firms.Coverage(date(2018, 4, 1), date(2026, 7, 31))
    assert coverage["VIIRS_NOAA20_NRT"].covers(date(2026, 11, 29))


def test_plan_prefers_sp_then_nrt_and_respects_the_10_day_limit():
    coverage = firms.parse_availability(fixture_text("firms_availability.csv"))
    requests, uncovered = firms.plan_requests(date(2026, 7, 25), date(2026, 8, 14), coverage)
    assert requests == [
        ("VIIRS_NOAA20_SP", date(2026, 7, 25), date(2026, 7, 31)),
        ("VIIRS_NOAA20_NRT", date(2026, 8, 1), date(2026, 8, 10)),
        ("VIIRS_NOAA20_NRT", date(2026, 8, 11), date(2026, 8, 14)),
    ]
    assert uncovered == []


def test_plan_reports_days_no_product_covers():
    coverage = firms.parse_availability(fixture_text("firms_availability.csv"))
    requests, uncovered = firms.plan_requests(date(2026, 11, 29), date(2026, 12, 1), coverage)
    assert requests == [("VIIRS_NOAA20_NRT", date(2026, 11, 29), date(2026, 11, 29))]
    assert uncovered == [date(2026, 11, 30), date(2026, 12, 1)]


def handler(url, params):
    if url.endswith(f"/data_availability/csv/{KEY}/all"):
        return FakeResponse(200, fixture_text("firms_availability.csv"))
    if f"/area/csv/{KEY}/VIIRS_NOAA20_NRT/74.0,16.5,84.5,26.0/3/2026-11-19" in url:
        return FakeResponse(200, fixture_text("firms_area_nrt.csv"))
    return FakeResponse(400, f"unexpected request {url}")


def test_ingest_writes_a_file_for_every_day_fetched(data_dir):
    client = FakeClient(handler, secrets=(KEY,))
    summary = firms.ingest(data_dir, date(2026, 11, 19), date(2026, 11, 21), KEY, client=client, now=NOW)

    assert summary == {"rows": 3, "days": 3, "uncovered_days": 0, "latest_data_date": "2026-11-21"}
    base = data_dir / "raw" / "firms" / "VIIRS_NOAA20_NRT"
    counts = {
        day: pq.read_table(storage.day_path(base, day)).num_rows
        for day in storage.date_range(date(2026, 11, 19), date(2026, 11, 21))
    }
    assert counts == {date(2026, 11, 19): 0, date(2026, 11, 20): 2, date(2026, 11, 21): 1}


def test_ingest_error_messages_hide_the_key(data_dir):
    def failing(url, params):
        if "data_availability" in url:
            return FakeResponse(200, fixture_text("firms_availability.csv"))
        return FakeResponse(403, f"Invalid MAP_KEY {KEY}")

    client = FakeClient(failing, secrets=(KEY,))
    with pytest.raises(firms.FirmsError) as excinfo:
        firms.ingest(data_dir, date(2026, 11, 19), date(2026, 11, 19), KEY, client=client, now=NOW)
    assert KEY not in str(excinfo.value)
