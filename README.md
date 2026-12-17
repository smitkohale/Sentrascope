# SentraScope

Environmental data for India, with the source on every number: live air quality, fire and UV layers on a map, and a Sentinel-2 analysis of urban growth in Nagpur district.

**Status:** work in progress. Phase 0 (every displayed number traced to a source, plus a cleanup) is done. Phase 1, a daily data pipeline for the Nagpur region, is built and tested and starts collecting once its API keys are added. See the [roadmap](#roadmap) and [CHANGELOG](CHANGELOG.md).

**Live demo:** [sentrascope.onrender.com](https://sentrascope.onrender.com). It's on a free tier, so the first visit after a quiet spell takes about a minute to wake up.

## What it does today

| Layer | Source | What you see | Limits |
| --- | --- | --- | --- |
| Air quality | [WAQI](https://aqicn.org/) API (republishes CPCB and other agencies) | AQI at the station nearest the map centre, with its name, distance and reading time | US EPA AQI scale, not India's NAQI. The nearest station can be far away. |
| Active fires | [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/) near-real-time (VIIRS on NOAA-20, then NOAA-21, then MODIS) | India-only detections from the last 7 days, coloured by fire radiative power | Misses small fires and fires under cloud or smoke. Gas flares and industrial heat show up too. State views use a rough bounding box. |
| UV index | [Open-Meteo](https://open-meteo.com/) forecast API | Current and today's peak UV at the map centre | A model estimate, not a sensor reading. |
| Urban growth (Nagpur) | Sentinel-2 surface reflectance and Google Dynamic World on Earth Engine | Built-up gain between two dates, and how much of it was on former tree cover, water or scrub | Not yet validated. Dry bare soil can look built-up. Dates in different seasons produce false change. |

Rules the code follows:
- Every value shows its source and when it was measured.
- If a source doesn't answer, the UI says "No data". It never fills the gap with an estimate.
- Limits are shown next to the data, not buried in the docs.

## How it works

```mermaid
flowchart LR
  B[Browser] -- /api/air-quality --> API[Express API]
  B -- /api/thermal/fires --> API
  B -- /api/urbanization/* --> API
  B -- UV, called directly --> OM[Open-Meteo]
  API --> WAQI[WAQI]
  API --> FIRMS[NASA FIRMS]
  API --> GEE[Google Earth Engine]
```

```text
frontend/          React + Vite + Tailwind + Leaflet
backend/           Express API in TypeScript: proxies WAQI and NASA FIRMS (with caching and
                   rate limits) and runs the Earth Engine analysis
shared/api-spec/   OpenAPI spec for the health, config, air-quality and fires endpoints
shared/api-zod/    Zod schemas generated from the spec, used to validate requests and responses
pipeline/          Python: daily ingestion of fires, CPCB air quality and weather into Parquet
transform/         dbt project (DuckDB): cleans, joins and tests that data, one row per day
```

### Data pipeline

The live map answers "what's happening now". The [pipeline](pipeline/README.md) builds the history needed to ask "why": every day, a GitHub Actions job stores NASA FIRMS fire detections within 500 km of Nagpur, PM2.5 and PM10 from the city's CPCB stations (via OpenAQ) and ERA5 weather as Parquet on the [`data` branch](https://github.com/smitkohale/Sentrascope/tree/data), rebuilds a DuckDB warehouse with dbt, and publishes `nagpur_daily.csv` only if every data test passes.

The modelling decisions are written down and tested: the CPCB 16-hour rule for daily averages, stuck-sensor and range checks, vector-averaged wind for "upwind" fires, excluding industrial heat sources from fire counts, and keeping "unknown" separate from "zero". Details, a data dictionary and the limitations are in [`pipeline/README.md`](pipeline/README.md).

### Urban growth method

All of this runs on Google Earth Engine; the code is in [`backend/src/routes/urbanization.ts`](backend/src/routes/urbanization.ts).

1. For each date, take the median of every `COPERNICUS/S2_SR_HARMONIZED` scene within ±45 days that is under 20% cloudy, with cloud, shadow, cirrus and snow pixels masked using the SCL band.
2. Compute NDBI = (B11 − B8) / (B11 + B8) for both composites.
3. Count a pixel as **built-up gain** if NDBI rose by more than the threshold (default 0.15) and the later NDBI is above 0, then remove isolated pixels with a 20 m focal min/max pass.
4. Take the most common `GOOGLE/DYNAMICWORLD/V1` label in the *earlier* window to see what the land was before. Gain on tree cover, water, flooded vegetation or shrub & scrub is reported separately. Land cover says nothing about ownership or legality.
5. Sum areas with `ee.Image.pixelArea()` at 20 m, over the FAO GAUL 2015 boundary of Nagpur district.

This hasn't been checked against ground truth yet. A stratified accuracy assessment is part of Phase 2.

## Run it locally

You need Node.js 20+ and pnpm.

```bash
pnpm install
cp .env.example .env        # every key is optional
pnpm --filter @workspace/api-server run dev    # API on http://localhost:8080
pnpm --filter @workspace/sentrascope run dev   # site on http://localhost:5173
```

Without keys, the site runs and each panel says which key is missing. To turn a layer on, add its key to `.env`:

| Variable | Turns on | Where to get it |
| --- | --- | --- |
| `WAQI_API_TOKEN` | Air quality | Free token from [aqicn.org/data-platform/token](https://aqicn.org/data-platform/token/) |
| `NASA_FIRMS_MAP_KEY` | Active fires | Free MAP_KEY from [FIRMS](https://firms.modaps.eosdis.nasa.gov/api/map_key/) |
| `GEE_SERVICE_ACCOUNT_KEY`, `GEE_PROJECT_ID` | Urban growth | A service-account JSON key (on one line) for a Cloud project registered for Earth Engine |

UV needs no key.

Other commands:

```bash
pnpm run typecheck                               # all packages
pnpm run build                                   # typecheck + production builds
pnpm --filter @workspace/api-spec run codegen    # regenerate Zod schemas after editing openapi.yaml
```

In production (`NODE_ENV=production`), the API also serves the built frontend from `frontend/dist/public`.

The data pipeline is Python (3.11+) and runs separately; see [`pipeline/README.md`](pipeline/README.md#run-it-yourself).

## Roadmap

- [x] **Phase 0: real data only.** Removed values that weren't backed by data, fixed the Earth Engine method, dropped accounts and the database, deleted dead code. Details in the [CHANGELOG](CHANGELOG.md).
- [ ] **Phase 1: a pipeline with history.** A scheduled Python job (GitHub Actions) that stores daily NASA FIRMS, CPCB station and ERA5 weather data for the Nagpur region as Parquet, models it with DuckDB and dbt (with data tests), and exports static files for the site. *Built and tested; daily collection starts once the API keys are added and it's merged.*
- [ ] **Phase 2: findings.** (a) How much regional crop and forest fires add to Nagpur's PM2.5, controlling for weather, season and Diwali. (b) A yearly 2018–2025 built-up map for Nagpur with a stratified accuracy assessment and area estimates with confidence intervals.
- [ ] **Phase 3: ship.** Static hosting with no cold starts, a demo GIF, a write-up of the findings, and the cleaned dataset published openly.

## How this was built

Built by [Smit Kohale](https://github.com/smitkohale). The first prototype was made on Replit. [Arpit (@ArpitK24)](https://github.com/ArpitK24) contributed fixes to the original sign-up and verification flow, which was later removed. AI coding tools were used during development, including Claude for the Phase 0 cleanup. The sources and methods above are documented so anyone can check the numbers.

Found a number that looks wrong? Please [open an issue](https://github.com/smitkohale/Sentrascope/issues).

## Data sources and credits

- **WAQI (World Air Quality Index):** free API for non-commercial use; readings originate from CPCB and other agencies, credited next to each reading.
- **NASA FIRMS:** fire detections from NASA's Fire Information for Resource Management System (LANCE), part of NASA ESDIS.
- **Open-Meteo:** UV forecasts and historical weather, CC BY 4.0. The historical data contains modified Copernicus Climate Change Service information (ERA5).
- **OpenAQ:** CPCB station data used by the pipeline is retrieved through the OpenAQ API; credit both OpenAQ and CPCB when reusing it.
- **Copernicus Sentinel-2:** contains modified Copernicus Sentinel data, processed in Google Earth Engine.
- **Google Dynamic World:** CC BY 4.0; produced by Google in partnership with the National Geographic Society and the World Resources Institute.
- **Base maps:** © OpenStreetMap contributors, © CARTO; satellite base imagery © Esri.

## License

[MIT](LICENSE)
