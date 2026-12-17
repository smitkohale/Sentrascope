from datetime import date, datetime

import pyarrow.parquet as pq
import pytest

from sentrascope_pipeline import storage
from sentrascope_pipeline.sources import weather
from tests.helpers import NOW, FakeClient, FakeResponse, fixture_json


def test_parses_local_times_and_keeps_nulls():
    rows = weather.parse_archive(fixture_json("weather_archive.json"), NOW).to_pylist()
    assert len(rows) == 3
    assert rows[0]["time_local"] == datetime(2026, 11, 20, 0, 0)
    assert rows[0]["date_local"] == date(2026, 11, 20)
    assert rows[1]["wind_direction_10m"] == 61.0
    assert rows[0]["boundary_layer_height"] == 145.0
    assert rows[1]["cloud_cover"] == 30.0
    assert rows[2]["temperature_2m"] is None
    assert rows[0]["latitude"] == 21.125


def test_api_errors_are_raised():
    with pytest.raises(weather.WeatherError, match="out of allowed range"):
        weather.parse_archive(
            {"error": True, "reason": "Parameter 'start_date' is out of allowed range"}, NOW
        )


def test_missing_variables_are_an_error_not_silent_nulls():
    payload = fixture_json("weather_archive.json")
    del payload["hourly"]["wind_speed_10m"]
    with pytest.raises(weather.WeatherError, match="wind_speed_10m"):
        weather.parse_archive(payload, NOW)


def test_ingest_asks_for_local_time_and_metres_per_second(data_dir):
    client = FakeClient(lambda url, params: FakeResponse(payload=fixture_json("weather_archive.json")))
    summary = weather.ingest(data_dir, date(2026, 11, 20), date(2026, 11, 21), client=client, now=NOW)

    ((url, params),) = client.calls
    assert url == weather.BASE_URL
    assert params["timezone"] == "Asia/Kolkata"
    assert params["wind_speed_unit"] == "ms"
    assert params["start_date"] == "2026-11-20" and params["end_date"] == "2026-11-21"
    assert summary == {"rows": 3, "latest_data_date": "2026-11-20"}
    base = data_dir / "raw" / "weather"
    assert pq.read_table(storage.day_path(base, date(2026, 11, 21))).num_rows == 0
