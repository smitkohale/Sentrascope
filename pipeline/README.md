# SentraScope data pipeline

A daily record of three things for Nagpur: fire detections within 500 km, PM2.5 and PM10 at the city's CPCB monitoring stations, and the weather. It's the groundwork for the question Phase 2 asks: **how much do crop and forest fires across central India add to Nagpur's PM2.5?** Answering that needs years of clean, aligned daily data, and nothing public provides it in one place.

This directory is the Python ingestion code. The dbt project that models the data is in [`../transform`](../transform), and the schedule is in [`../.github/workflows/pipeline.yml`](../.github/workflows/pipeline.yml).

## How it runs

```mermaid
flowchart LR
  F[NASA FIRMS<br>VIIRS NOAA-20] --> I
  O[OpenAQ<br>CPCB stations] --> I
  W[Open-Meteo<br>ERA5 weather] --> I
  I[sentrascope ingest<br>Python] --> R[(raw Parquet<br>one file per source per day)]
  R --> D[sentrascope transform<br>dbt + DuckDB, with tests]
  D --> E[sentrascope export]
  E --> X[exports: CSV, JSON, status]
```

Every morning at 08:47 IST, GitHub Actions:

1. Fetches the last few days from each source (3 days for fires and air, 10 for weather, so late or corrected data gets picked up) and writes one Parquet file per source per day to the [`data` branch](https://github.com/smitkohale/Sentrascope/tree/data). Re-fetching a day replaces its file, so any range can be re-run safely.
2. Commits the raw files, then rebuilds a DuckDB warehouse from all of them with dbt and runs every data test and unit test.
3. Only if all tests pass, rewrites `exports/` and commits it. A failed test never publishes bad numbers, and never loses fetched data.
4. Fails the run, so GitHub emails the repo owner, if any source errored or its newest data is older than expected.

## Outputs

On the `data` branch:

| File | What it is |
| --- | --- |
| `exports/nagpur_daily.csv` (and `.json`) | One row per day: city PM2.5 and PM10, weather, fires by distance band. See the [data dictionary](#data-dictionary). |
| `exports/air_stations.json` | The CPCB reference monitors found in the Nagpur area and how many valid days each has. |
| `exports/status.json` | When the pipeline last ran, whether each source succeeded, and how fresh its data is. |
| `raw/` | Everything as fetched, as Parquet, so the whole warehouse can be rebuilt from scratch. |

## Sources

| Source | What's used | Time | Key |
| --- | --- | --- | --- |
| [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/) | VIIRS 375 m active-fire detections from NOAA-20, in a box covering 500 km around Nagpur. Standard-processing (reprocessed) data replaces near-real-time data for a day once it exists. | NOAA-20 passes over around 01:30 and 13:30 local time. | `NASA_FIRMS_MAP_KEY` |
| [OpenAQ](https://openaq.org/) v3 | Hourly PM2.5 and PM10 from CPCB reference monitors in the Nagpur area. Low-cost sensors are excluded. | Hourly averages, near real time. | `OPENAQ_API_KEY` |
| [Open-Meteo](https://open-meteo.com/) historical API | Hourly temperature, humidity, precipitation, 10 m wind, cloud cover and boundary-layer height at Zero Mile, from ERA5-based reanalysis. | About five days behind. | none |

Suomi NPP stopped producing data on 2 November 2026, so the pipeline uses NOAA-20, which carries an identical VIIRS instrument in the same orbit.

## Method

Every rule below is in the dbt models, documented next to the SQL, and most have a test.

**Days are India Standard Time.** Raw data is stored as each source delivers it (UTC for fires and air, IST for weather) and converted when grouping by day. An IST date starts at 18:30 UTC the day before, so a night-time fire at 20:06 UTC on 29 October counts toward 30 October.

**Air quality follows the CPCB 24-hour rule.** An hourly value is valid if it's present, positive, plausible (PM2.5 at most 1,000 and PM10 at most 2,000 µg/m³) and not part of a run of six or more identical readings, which usually means a stuck instrument. A station's daily average needs at least 16 valid hours, as in CPCB's practice; otherwise it's left empty. The city value is the mean of the stations that have a valid day, and the number of stations is published alongside it.

**Fires are counted conservatively.** Only VIIRS detections with nominal or high confidence count. Distance is great-circle distance from Zero Mile, in bands of 0–100, 100–300 and 300–500 km.

**Industrial heat is excluded.** Steel plants, kilns and flares show up as "fires" every month of the year, while crop and forest fires are seasonal. A grid cell of about 2 km with detections in at least 6 of the 12 calendar months, or labelled as a static source by FIRMS, is excluded from the counts. Those detections are counted separately so the exclusion stays visible. This heuristic needs a long history to work.

**Upwind uses a vector mean wind.** Wind directions are averaged as vectors, since the plain average of 350° and 10° would be 180° instead of north. A fire is upwind if its bearing from Nagpur is within 45° of the direction the day's mean wind came from. A steadiness score (from 0 to 1) says whether the day's wind direction means anything.

**Downwind fires are a built-in placebo.** Fires within 45° of the direction the wind blew *towards* are counted too. Their smoke shouldn't reach Nagpur, so if they "predict" Nagpur's PM2.5 as well as upwind fires do, the link is coming from something else, such as weather that both helps fires spread and traps pollution.

**Mixing depth is recorded.** The boundary-layer height (how deep the air that pollution mixes into is) drives much of PM2.5's day-to-day swing, especially on calm winter nights, so it's kept as a control for Phase 2.

**Empty means unknown, never zero.** Days with no data still get a row. Fire counts stay empty until both UTC days overlapping the IST date have been fetched, and upwind counts stay empty when that day's weather is incomplete.

## Data dictionary

`exports/nagpur_daily.csv`, one row per IST date:

| Column | Unit | Meaning |
| --- | --- | --- |
| `date_ist` | date | Calendar day in India Standard Time |
| `pm25_mean_ugm3`, `pm10_mean_ugm3` | µg/m³ | Mean of the stations' valid 24-hour averages |
| `pm25_stations`, `pm10_stations` | count | Stations with a valid day. Treat days with a single station with care |
| `temperature_mean_c`, `temperature_min_c`, `temperature_max_c` | °C | 2 m air temperature |
| `relative_humidity_mean_pct` | % | 2 m relative humidity |
| `precipitation_mm` | mm | Total for the day |
| `wind_speed_mean_ms` | m/s | Mean 10 m wind speed |
| `wind_from_deg` | degrees | Direction the day's mean wind came from, clockwise from north |
| `wind_steadiness` | 0–1 | 1 = one direction all day; near 0 = variable |
| `cloud_cover_mean_pct` | % | Mean total cloud cover (cloud also hides fires from the satellite) |
| `boundary_layer_height_mean_m`, `boundary_layer_height_max_m` | m | Mean and deepest mixing layer of the day |
| `fires_known` | true/false | Both UTC days overlapping this date have been fetched |
| `fires_0_100km`, `fires_100_300km`, `fires_300_500km` | count | Confident, non-industrial detections by distance from Zero Mile |
| `fires_upwind_500km` | count | Those within 500 km whose bearing is within 45° of the direction the wind came from |
| `fires_downwind_500km` | count | Those within 45° of the direction the wind blew towards: the placebo |
| `frp_sum_500km_mw` | MW | Total fire radiative power of those detections, a rough proxy for how much is burning |
| `static_detections_excluded` | count | Confident detections left out as likely industrial heat |

Every intermediate table is described in the dbt YAML files under `transform/models`.

## Tests

- **Python:** unit tests for each source's parser, request planning (FIRMS's 10-day limit, standard processing before near real time), pagination, retries with rate-limit headers, and making sure API keys never appear in error messages or logs.
- **End to end:** generated API responses go through the real ingest code, `dbt build` and the export, and the resulting daily table is checked against numbers worked out by hand (see `tests/fake_apis.py`).
- **dbt data tests** on every model: uniqueness, ranges, accepted values, relationships, and checks that the distance bands add up to the detection-level table.
- **dbt unit tests** for the logic that's easy to get wrong: stuck sensors, the 16-hour rule, circular wind averaging, the industrial-heat rule, distance and bearing, and "unknown" versus "zero" fire days.

- **Live API check** ([`live-check.yml`](../.github/workflows/live-check.yml)): every Monday, and on any pull request that touches the pipeline, the whole pipeline runs against the real APIs for the last few days, dbt tests included, without saving anything. It catches API changes before they break the daily job.

The unit-test fixtures follow each API's documented response format with made-up values, so tests never depend on the network; the live check covers the real services.

## Run it yourself

You need Python 3.11 or newer. From the repository root:

```bash
python -m venv .venv
source .venv/bin/activate              # Windows: .venv\Scripts\activate
pip install -c pipeline/constraints.txt -e "./pipeline[dev]"

export NASA_FIRMS_MAP_KEY=your-key     # Windows PowerShell: $env:NASA_FIRMS_MAP_KEY="your-key"
export OPENAQ_API_KEY=your-key

sentrascope ingest --start 2026-11-01 --end 2026-11-07   # writes ./data/raw
sentrascope transform                                     # builds ./warehouse.duckdb, runs all dbt tests
sentrascope export                                        # writes ./data/exports
sentrascope check                                         # exit code 1 if a source failed or is stale
sentrascope summary                                       # Markdown table of the last run
```

Without a key, that source is skipped and the others still run (weather needs no key). Run the tests with `pytest` from the `pipeline` directory. Explore the warehouse with any DuckDB client, for example `duckdb warehouse.duckdb "select * from fct_nagpur_daily"`.

## Setting up the daily job

1. Get a free [FIRMS MAP_KEY](https://firms.modaps.eosdis.nasa.gov/api/map_key/) and a free [OpenAQ API key](https://docs.openaq.org/using-the-api/api-key).
2. In the GitHub repository, open **Settings → Secrets and variables → Actions** and add them as repository secrets named `NASA_FIRMS_MAP_KEY` and `OPENAQ_API_KEY`.
3. Merge to `main`. Scheduled workflows only run from the default branch.
4. To load history, open **Actions → Data pipeline → Run workflow** and enter a start and end date. A year or two per run keeps each run short; OpenAQ's rate limit is the slow part.

GitHub pauses scheduled workflows in public repositories after 60 days without activity. If the daily runs stop, re-enable the workflow from the Actions tab.

## Limitations

- A handful of stations can't capture a whole city's air. Stations go offline, and OpenAQ's copy of CPCB data can have gaps the CPCB portal doesn't.
- VIIRS sees each spot about twice a day. It misses short fires and fires under cloud or thick smoke, and fire radiative power is a snapshot at overpass time, not a daily emission.
- The industrial-heat rule is a heuristic and will misclassify some cells in both directions.
- "Upwind" uses same-day wind, but smoke from 300–500 km away takes a day or two to arrive. Phase 2 tests lagged effects.
- Weather is reanalysis at one grid point, not a weather station.
- This pipeline measures; it doesn't establish cause. That's Phase 2's job, with controls for weather, season and festivals.

## Layout

```text
pipeline/
  src/sentrascope_pipeline/
    sources/       firms.py, openaq.py, weather.py: fetch and parse each API
    http.py        retries, rate-limit handling, key redaction
    storage.py     Parquet layout: one file per source per day
    cli.py         sentrascope ingest | transform | export | check
    export.py      runs dbt, writes exports/
    report.py      the Markdown summary shown on each Actions run
  tests/           unit tests, fixtures, generated APIs and the end-to-end test
  constraints.txt  exact dependency versions CI tests with
transform/         dbt project: staging -> intermediate -> marts, macros, tests
```
