# Changelog

## Unreleased — Phase 1: a data pipeline with history

### Added
- `pipeline/`: a Python package (`sentrascope ingest | transform | export | check`) that fetches NASA FIRMS VIIRS detections within 500 km of Nagpur, hourly PM2.5 and PM10 from CPCB reference monitors via OpenAQ, and ERA5 weather from Open-Meteo, and stores one Parquet file per source per day. Re-running any date range is safe.
- `transform/`: a dbt project on DuckDB with staging, intermediate and mart models. It applies the CPCB 16-hour rule for daily averages, flags stuck and implausible sensor readings, averages wind as a vector, flags likely industrial heat sources, counts confident fires by distance band and upwind direction, and keeps unknown days as NULL rather than zero.
- Downwind fire counts as a placebo for the upwind counts, plus daily cloud cover and boundary-layer height as controls for the Phase 2 analysis.
- Tests: Python unit tests, an end-to-end test (generated API responses through ingest, dbt and export, checked against hand-worked numbers), dbt data tests on every model, and dbt unit tests for the trickiest logic.
- `live-check.yml`: runs the whole pipeline against the real APIs every Monday and on pipeline pull requests, without saving anything. `sentrascope summary` posts a table of each run to its Actions page.
- GitHub Actions: `ci.yml` typechecks and builds the web app and lints and tests the pipeline on every pull request; `pipeline.yml` runs the pipeline daily and on demand for backfills, committing to a `data` branch. Exports are only updated when every dbt test passes. Actions are pinned to commit SHAs and Python dependencies to exact versions (`pipeline/constraints.txt`).

## 0.2.0 — Phase 0: real data only

The goal of this release: every number on the site traces back to a named source or to code that computes it.

### Removed values that weren't backed by data
- Headline figures with no analysis behind them: "98.4% predictive precision", "78.4% NDBI accuracy", "1.2M+ hectares scanned" and the static km² / % figures on the urbanization pages.
- Hardcoded per-state AQI values and the "threat level" computed from them.
- "Noise" levels in dB, which came from a formula over made-up industrial scores. There is no public noise feed, so the layer is gone.
- Heatmap intensities generated with `Math.random()`, and a trend sparkline generated from the current value.
- The urbanization "simulated mode", including invented expansion zones next to real place names and a synthetic NDBI time series.
- Formula estimates that silently replaced failed API calls (AQI, fire counts, UV).
- Privacy and ethics copy describing infrastructure that doesn't exist (IoT sensors, "quantum-resistant" hashing, Indian data centres).

### Fixed
- Dynamic World class values: the mask used 4 and 6 as "flooded vegetation" and "shrub", but in Dynamic World 4 is crops and 6 is built. Land cover is now read from *before* the change, and the layer is described as land-cover change rather than "illegal encroachment".
- Switched from `COPERNICUS/S2_SR` to `COPERNICUS/S2_SR_HARMONIZED` (newer scenes carry a +1000 offset in the old collection).
- Areas are measured at 20 m (the SWIR band's resolution) instead of 200 m; the endpoint validates its inputs and reports how many scenes went into each composite.
- Fire data comes from the FIRMS country endpoint, so it is India-only (a lat/lon rectangle also picked up neighbouring countries). A state with no detections now shows 0, not the all-India count.
- Fire data now comes from VIIRS on NOAA-20 (then NOAA-21, then MODIS). The old code asked for Suomi NPP first, and Suomi NPP stopped producing data on 2 November 2026, so it could have reported "0 fires".
- WAQI no longer falls back to the `demo` token, which only ever returns Shanghai.
- AQI categories now follow the US EPA scale that WAQI publishes; the UI says it is not India's NAQI.
- Map attribution (OpenStreetMap, CARTO, Esri, Copernicus) is visible again.
- Unknown `/api/*` paths return a JSON 404 instead of the HTML app.
- `pnpm install --frozen-lockfile` works again (the lockfile was out of sync with the workspace overrides).

### Removed features
- Accounts, email verification, password reset, alert settings and scheduled report emails, along with the Supabase/Drizzle database. The dashboard is public. This also removed several security issues (a hardcoded JWT fallback secret, an endpoint any logged-in user could use to email every subscriber, and an unauthenticated cache-clearing endpoint).
- The OpenUV and data.gov.in proxies (UV now comes from Open-Meteo; CPCB data moves to the Phase 1 pipeline).
- Client-side event logging and IP addresses in server logs.

### Cleanup
- Deleted about 50 unused UI components, the unused generated React Query client and the packages only they needed (535 → 376 resolved packages).
- Upgraded react-leaflet to v5, which supports React 19.
- Added an MIT `LICENSE` file to match `package.json`.
