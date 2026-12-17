"""Study-area settings. Change them here, not inside the source modules."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class BBox:
    """A lon/lat rectangle: west, south, east, north (degrees)."""

    west: float
    south: float
    east: float
    north: float

    def as_csv(self) -> str:
        # FIRMS (west,south,east,north) and OpenAQ (minX,minY,maxX,maxY) use the same order.
        return f"{self.west},{self.south},{self.east},{self.north}"

    def contains(self, lat: float, lon: float) -> bool:
        return self.south <= lat <= self.north and self.west <= lon <= self.east


# Reference point for distances and bearings: the Zero Mile marker in Nagpur.
NAGPUR_LAT = 21.1458
NAGPUR_LON = 79.0882
TIMEZONE = "Asia/Kolkata"

# Roughly 500 km around Nagpur: Vidarbha, most of Madhya Pradesh, Chhattisgarh and
# northern Telangana. dbt computes exact distances and drops anything beyond 500 km.
FIRE_BBOX = BBox(west=74.0, south=16.5, east=84.5, north=26.0)

# Nagpur city and its edges, where the CPCB monitoring stations are.
AIR_BBOX = BBox(west=78.85, south=20.95, east=79.35, north=21.35)

# Suomi NPP stopped producing data on 2026-11-02, so the pipeline uses VIIRS on NOAA-20.
# SP = standard processing (archive, months behind); NRT = near real time.
FIRMS_SP_SOURCE = "VIIRS_NOAA20_SP"
FIRMS_NRT_SOURCE = "VIIRS_NOAA20_NRT"
FIRMS_MAX_DAYS_PER_REQUEST = 10

# Pollutants to collect from each station (OpenAQ parameter names).
OPENAQ_PARAMETERS = ("pm25", "pm10")

# Hourly ERA5-based variables from Open-Meteo's archive API.
WEATHER_HOURLY_VARIABLES = (
    "temperature_2m",
    "relative_humidity_2m",
    "precipitation",
    "wind_speed_10m",
    "wind_direction_10m",
    "cloud_cover",
    # How deep the layer that pollution mixes into is: low on calm winter nights, which
    # traps PM2.5 near the ground. A key control for the Phase 2 analysis.
    "boundary_layer_height",
)

SOURCES = ("firms", "openaq", "weather")

# A daily run re-fetches this many trailing days to pick up late-arriving data.
DAILY_LOOKBACK_DAYS = {"firms": 3, "openaq": 3, "weather": 10}

# `sentrascope check` fails if a configured source's newest data is older than this.
MAX_AGE_DAYS = {"firms": 3, "openaq": 4, "weather": 10}

# API keys come from the environment (GitHub Actions secrets in production).
KEY_ENV = {"firms": "NASA_FIRMS_MAP_KEY", "openaq": "OPENAQ_API_KEY", "weather": None}


def api_key(source: str) -> str | None:
    name = KEY_ENV[source]
    if name is None:
        return None
    value = os.environ.get(name, "").strip()
    return value or None
