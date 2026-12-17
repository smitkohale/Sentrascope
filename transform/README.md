# SentraScope dbt project

Turns the raw Parquet files written by [`../pipeline`](../pipeline/README.md) into tested daily tables, using dbt on DuckDB. Run it through the pipeline CLI from the repository root, which sets the paths dbt needs:

```bash
sentrascope transform --data-dir data --warehouse warehouse.duckdb
```

## Models

```text
staging/        one view per raw source: types, UTC -> IST dates, standard over near-real-time fire data
  stg_firms__detections, stg_firms__coverage, stg_openaq__hours, stg_openaq__locations, stg_weather__hourly

intermediate/   the rules
  int_air__hourly_qc        validity flags per hourly value (range, stuck sensor)
  int_air__station_daily    24-hour means, NULL below 16 valid hours (CPCB)
  int_weather__daily        daily weather, vector-mean wind and its steadiness
  int_fires__static_cells   ~2 km cells treated as industrial heat, not fires

marts/          what gets exported
  fct_nagpur_daily          one row per IST date: PM, weather, fires by band and upwind
  fct_fire_detections       each detection within 500 km: distance, bearing, upwind/downwind, flags
  dim_air_stations          the CPCB monitors and their usable days
```

Thresholds (the 16-hour rule, the stuck-sensor run length, the 500 km radius, the 45° upwind and downwind cones, the industrial-heat rule) are `vars` in [`dbt_project.yml`](dbt_project.yml), so each one is set in one place.

## Tests

- Generic data tests in the `_*.yml` files next to each layer (`accepted_range` and `unique_combination` are defined in [`macros/generic_tests.sql`](macros/generic_tests.sql)).
- Singular tests in [`tests/`](tests): fire bands reconcile with the detection table, upwind plus downwind never exceeds the total, no future dates, and station days follow the 16-hour rule.
- Unit tests in the same YAML files, with small hand-made inputs, for stuck sensors, the 16-hour rule, circular wind averaging, the industrial-heat rule, distance and bearing, and unknown versus zero fire days.
