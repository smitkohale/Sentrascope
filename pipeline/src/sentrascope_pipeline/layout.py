"""Creates the data directory's fixed files: placeholder Parquet files and a README."""

from __future__ import annotations

from pathlib import Path

from . import schemas, storage

PLACEHOLDERS = {
    ("raw", "firms"): schemas.FIRMS,
    ("raw", "openaq", "hours"): schemas.OPENAQ_HOURS,
    ("raw", "openaq", "locations"): schemas.OPENAQ_LOCATIONS,
    ("raw", "weather"): schemas.WEATHER_HOURLY,
}

DATA_README = """\
# SentraScope data

This branch is written by the daily pipeline in the main branch
(`.github/workflows/pipeline.yml`). Don't edit it by hand.

- `raw/`: one Parquet file per source per day, exactly as fetched (see `pipeline/README.md`).
  An empty file means the day was fetched and had no rows.
- `exports/`: tables built by dbt (`nagpur_daily.csv`, `nagpur_daily.json`,
  `air_stations.json`) and `status.json` (last run and freshness per source).
- `state/ingest.json`: the last run of each source.

## Sources and credits

- Fires: NASA FIRMS (VIIRS on NOAA-20). We acknowledge the use of data from NASA's Fire
  Information for Resource Management System (FIRMS), part of NASA's Earth Science Data
  and Information System (ESDIS).
- Air quality: CPCB continuous monitoring stations, via the OpenAQ API.
- Weather: Open-Meteo historical weather API (ERA5 reanalysis, Copernicus Climate Change
  Service), CC BY 4.0.

Check each source's terms before reusing the data.
"""


def ensure(data_dir: Path) -> None:
    for parts, schema in PLACEHOLDERS.items():
        storage.ensure_placeholder(data_dir.joinpath(*parts), schema)
    readme = data_dir / "README.md"
    if not readme.exists():
        readme.write_text(DATA_README)
