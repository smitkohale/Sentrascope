"""Offline stand-ins for FIRMS, OpenAQ and Open-Meteo that generate data for any window.

The planted values make the end-to-end test's expected numbers easy to check by hand:

- Fires (UTC): one 103.7 km due east of Zero Mile at 08:12 on 30 Oct (13:42 IST), one
  103.7 km due west at 08:15, one 55.6 km due north at 20:06 on 29 Oct (01:36 IST on
  30 Oct), one low-confidence fire, and one 645 km away. With the wind from the east all
  day, the east fire is upwind, the west fire downwind and the north fire neither.
- Air: station A reports every hour; station B misses 00:00-11:00 UTC on 31 Oct, which
  leaves its IST 31 Oct with 12 valid hours, short of the 16 needed.
- Weather: 24 hours a day, wind from 90° at 3 m/s, so a fire due west is downwind.
  The boundary layer is 300 m for the first 8 hours of each day and 1200 m after.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta

from tests.helpers import FakeResponse, fixture_json, fixture_text

FIRMS_KEY = "e2e-firms-key"
OPENAQ_KEY = "e2e-openaq-key"

FIRMS_HEADER = (
    "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,"
    "confidence,version,bright_ti5,frp,daynight"
)
DETECTIONS = [
    # latitude, longitude, UTC date, UTC time, confidence, FRP (MW)
    (21.1458, 80.0882, "2026-10-30", "0812", "n", 4.0),
    (21.1458, 78.0882, "2026-10-30", "0815", "n", 3.0),
    (21.6458, 79.0882, "2026-10-29", "2006", "h", 2.0),
    (19.0000, 77.0000, "2026-10-30", "0800", "l", 1.0),
    (24.9000, 83.9000, "2026-10-30", "0754", "n", 7.5),
]


def firms(url: str, params: dict) -> FakeResponse:
    if url.endswith(f"/data_availability/csv/{FIRMS_KEY}/all"):
        return FakeResponse(200, fixture_text("firms_availability.csv"))
    parts = url.split("/")
    if "area" not in parts or FIRMS_KEY not in parts:
        return FakeResponse(400, "Invalid request")
    first = date.fromisoformat(parts[-1])
    last = first + timedelta(days=int(parts[-2]) - 1)
    lines = [FIRMS_HEADER]
    for lat, lon, day, time, confidence, frp in DETECTIONS:
        if first <= date.fromisoformat(day) <= last:
            daynight = "D" if "0600" <= time <= "1200" else "N"
            lines.append(
                f"{lat},{lon},330.0,0.4,0.37,{day},{time},N20,VIIRS,{confidence},2.0NRT,295.0,{frp},{daynight}"
            )
    return FakeResponse(200, "\n".join(lines) + "\n")


SENSOR_BASE = {910011: 40, 910012: 90, 920021: 60}
SENSOR_CYCLE = {910011: 5, 910012: 7, 920021: 3}


def _station_b_outage(hour: datetime) -> bool:
    return hour.date() == date(2026, 10, 31) and hour.hour < 12


def openaq(url: str, params: dict) -> FakeResponse:
    if url.endswith("/locations"):
        return FakeResponse(payload=fixture_json("openaq_locations.json"))
    sensor_id = int(url.rstrip("/").split("/")[-2])
    start = datetime.fromisoformat(params["datetime_from"].replace("Z", ""))
    stop = datetime.fromisoformat(params["datetime_to"].replace("Z", ""))
    results = []
    hour = start
    while hour < stop:
        if not (sensor_id == 920021 and _station_b_outage(hour)):
            index = int(hour.timestamp() // 3600)
            results.append(
                {
                    "value": float(SENSOR_BASE[sensor_id] + index % SENSOR_CYCLE[sensor_id]),
                    "parameter": {
                        "id": 2,
                        "name": "pm25" if sensor_id != 910012 else "pm10",
                        "units": "µg/m³",
                    },
                    "period": {
                        "label": "1hour",
                        "datetimeFrom": {"utc": f"{hour:%Y-%m-%dT%H:%M:%S}Z"},
                        "datetimeTo": {"utc": f"{hour + timedelta(hours=1):%Y-%m-%dT%H:%M:%S}Z"},
                    },
                    "coverage": {"expectedCount": 4, "observedCount": 4, "percentComplete": 100.0},
                }
            )
        hour += timedelta(hours=1)
    page, limit = params["page"], params["limit"]
    return FakeResponse(
        payload={"meta": {"found": len(results)}, "results": results[(page - 1) * limit : page * limit]}
    )


def weather(url: str, params: dict) -> FakeResponse:
    first = date.fromisoformat(params["start_date"])
    last = date.fromisoformat(params["end_date"])
    times = []
    day = first
    while day <= last:
        times += [f"{day.isoformat()}T{h:02d}:00" for h in range(24)]
        day += timedelta(days=1)
    n = len(times)
    hourly = {
        "time": times,
        "temperature_2m": [round(18 + 8 * (i % 24 >= 10 and i % 24 <= 16), 1) for i in range(n)],
        "relative_humidity_2m": [60] * n,
        "precipitation": [0.0] * n,
        "wind_speed_10m": [3.0] * n,
        "wind_direction_10m": [90] * n,
        "cloud_cover": [20] * n,
        "boundary_layer_height": [300.0 if i % 24 < 8 else 1200.0 for i in range(n)],
    }
    return FakeResponse(
        payload={
            "latitude": 21.125,
            "longitude": 79.125,
            "timezone": "Asia/Kolkata",
            "utc_offset_seconds": 19800,
            "hourly": hourly,
        }
    )
