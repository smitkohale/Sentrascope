from datetime import date, datetime

import pyarrow.parquet as pq
import pytest

from sentrascope_pipeline import storage
from sentrascope_pipeline.sources import openaq
from tests.helpers import NOW, FakeClient, FakeResponse, fixture_json


def test_keeps_only_pm_sensors_at_reference_monitors():
    table = openaq.parse_locations(fixture_json("openaq_locations.json")["results"], NOW)
    rows = table.to_pylist()
    assert [(r["location_id"], r["sensor_id"], r["parameter"]) for r in rows] == [
        (900001, 910011, "pm25"),
        (900001, 910012, "pm10"),
        (900002, 920021, "pm25"),  # parameter name "PM25" normalised
    ]
    assert rows[0]["provider"] == "CPCB"
    assert rows[0]["latitude"] == pytest.approx(21.153)
    assert rows[0]["datetime_last"] == datetime(2026, 11, 29, 5, 0)


def test_parses_hours_in_utc_with_coverage():
    rows = openaq.parse_hours(
        fixture_json("openaq_sensor_hours.json")["results"],
        location_id=900001,
        sensor_id=910011,
        parameter="pm25",
        units="µg/m³",
        ingested_at=NOW,
    ).to_pylist()
    assert rows[0]["hour_start"] == datetime(2026, 11, 20, 0, 0)
    assert rows[0]["hour_date"] == date(2026, 11, 20)
    assert rows[0]["value"] == 41.5
    assert rows[1]["percent_complete"] == 50.0
    assert rows[1]["observed_count"] == 2


def test_follows_pages_until_a_short_page():
    pages = {1: [{"id": i} for i in range(openaq.PAGE_LIMIT)], 2: [{"id": "last"}]}
    client = FakeClient(lambda url, params: FakeResponse(payload={"results": pages[params["page"]]}))
    results = openaq._get_all_pages(client, f"{openaq.BASE_URL}/locations", {"bbox": "1,2,3,4"})
    assert len(results) == openaq.PAGE_LIMIT + 1
    assert [params["page"] for _, params in client.calls] == [1, 2]


def test_http_errors_are_raised_without_the_key():
    client = FakeClient(lambda url, params: FakeResponse(401, "bad key secret-k"), secrets=("secret-k",))
    with pytest.raises(openaq.OpenAQError) as excinfo:
        openaq._get_all_pages(client, f"{openaq.BASE_URL}/locations", {})
    assert "secret-k" not in str(excinfo.value)
    assert "401" in str(excinfo.value)


def test_ingest_requests_each_sensor_per_month_and_writes_utc_days(data_dir):
    hours = fixture_json("openaq_sensor_hours.json")

    def handler(url, params):
        if url.endswith("/locations"):
            assert params["bbox"] == "78.85,20.95,79.35,21.35"
            return FakeResponse(payload=fixture_json("openaq_locations.json"))
        if url.endswith("/sensors/910011/hours"):
            return FakeResponse(payload=hours)
        return FakeResponse(payload={"results": []})

    client = FakeClient(handler)
    summary = openaq.ingest(data_dir, date(2026, 11, 20), date(2026, 11, 21), "k", client=client, now=NOW)

    assert summary == {"rows": 2, "stations": 2, "sensors": 3, "latest_data_date": "2026-11-20"}
    hour_calls = [(url, params) for url, params in client.calls if "/hours" in url]
    assert len(hour_calls) == 3
    assert hour_calls[0][1]["datetime_from"] == "2026-11-20T00:00:00Z"
    assert hour_calls[0][1]["datetime_to"] == "2026-11-22T00:00:00Z"
    base = data_dir / "raw" / "openaq" / "hours"
    assert pq.read_table(storage.day_path(base, date(2026, 11, 20))).num_rows == 2
    assert pq.read_table(storage.day_path(base, date(2026, 11, 21))).num_rows == 0
    assert pq.read_table(data_dir / "raw" / "openaq" / "locations" / "current.parquet").num_rows == 3


def test_ingest_fails_loudly_when_no_monitors_are_found(data_dir):
    client = FakeClient(lambda url, params: FakeResponse(payload={"results": []}))
    with pytest.raises(openaq.OpenAQError, match="no reference monitors"):
        openaq.ingest(data_dir, date(2026, 11, 20), date(2026, 11, 20), "k", client=client, now=NOW)
