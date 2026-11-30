import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { logger } from "../lib/logger.js";

/*
 * Built-up change for Nagpur district, computed on Google Earth Engine.
 *
 *  1. Median Sentinel-2 surface-reflectance composite (S2_SR_HARMONIZED) for
 *     ±45 days around each date: scenes under 20% cloudy, SCL cloud / shadow /
 *     cirrus / snow pixels masked.
 *  2. NDBI = (B11 − B8) / (B11 + B8) for each composite.
 *  3. "Built-up gain" = NDBI rose by more than the threshold AND the recent
 *     NDBI is above 0, then a 20 m focal min/max pass removes isolated pixels.
 *  4. Dynamic World's most common label in the BASELINE window says what the
 *     land was before. We report how much gain was on tree cover, water,
 *     flooded vegetation or shrub & scrub ("natural cover"). Land cover says
 *     nothing about ownership or legality, so nothing is called "illegal".
 *  5. Areas are summed with ee.Image.pixelArea() at 20 m (the B11 band's
 *     native resolution).
 *
 * Not yet validated against ground truth (a stratified accuracy assessment is
 * on the roadmap). Treat the output as an experimental change map.
 */

const router = Router();

const S2_COLLECTION = "COPERNICUS/S2_SR_HARMONIZED";
const DW_COLLECTION = "GOOGLE/DYNAMICWORLD/V1";
const AOI_COLLECTION = "FAO/GAUL/2015/level2";
const AOI_DISTRICT = "Nagpur";
const HALF_WINDOW_DAYS = 45;
const MAX_CLOUDY_PIXEL_PERCENT = 20;
const AREA_SCALE_M = 20;
const CLEANING_RADIUS_M = 20;
const MIN_GAP_DAYS = 180;
// S2_SR_HARMONIZED starts 2017-03-28; keep the whole baseline window inside it.
const EARLIEST_FROM_DATE = "2017-05-15";
const MIN_THRESHOLD = 0.05;
const MAX_THRESHOLD = 0.5;

// Dynamic World V1 `label` values (from the dataset's class table).
const DW_LABEL = {
  water: 0,
  trees: 1,
  grass: 2,
  flooded_vegetation: 3,
  crops: 4,
  shrub_and_scrub: 5,
  built: 6,
  bare: 7,
  snow_and_ice: 8,
} as const;
const NATURAL_COVER = ["water", "trees", "flooded_vegetation", "shrub_and_scrub"] as const;
// SCL classes masked out: 3 cloud shadow, 8/9 cloud, 10 thin cirrus, 11 snow.
const SCL_MASKED = [3, 8, 9, 10, 11];

const DAY_MS = 86_400_000;
const CACHE_TTL_MS = 60 * 60 * 1000;
const tileCache = new Map<string, { result: unknown; expiresAt: number }>();

// Earth Engine calls are slow and count against the project's quota.
const analysisLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "rate_limited", message: "Too many analysis requests. Try again in a few minutes." },
});

class NotConfiguredError extends Error {}

function isConfigured(): boolean {
  return !!process.env.GEE_SERVICE_ACCOUNT_KEY && !!process.env.GEE_PROJECT_ID;
}

let eeReady: Promise<any> | null = null;

/** Authenticates once with the service account; concurrent callers share the same promise. */
function getEarthEngine(): Promise<any> {
  if (!eeReady) {
    eeReady = (async () => {
      const keyRaw = process.env.GEE_SERVICE_ACCOUNT_KEY;
      const project = process.env.GEE_PROJECT_ID;
      if (!keyRaw || !project) throw new NotConfiguredError("Earth Engine is not configured.");
      const key = JSON.parse(keyRaw);
      const mod = await import("@google/earthengine");
      const ee = (mod as any).default ?? mod;
      await new Promise<void>((resolve, reject) => {
        ee.data.authenticateViaPrivateKey(
          key,
          () => ee.initialize(null, null, () => resolve(), (err: unknown) => reject(new Error(String(err))), null, project),
          (err: unknown) => reject(new Error(String(err))),
        );
      });
      logger.info("Earth Engine initialized");
      return ee;
    })().catch((err) => {
      eeReady = null;
      throw err;
    });
  }
  return eeReady;
}

function getMapUrl(image: any, visParams: Record<string, unknown>): Promise<string> {
  return new Promise((resolve, reject) => {
    image.getMapId(visParams, (mapid: { urlFormat: string } | undefined, error?: string) => {
      if (error || !mapid) reject(new Error(String(error ?? "getMapId failed")));
      else resolve(mapid.urlFormat);
    });
  });
}

function getInfo<T>(obj: any): Promise<T> {
  return new Promise((resolve, reject) => {
    obj.getInfo((result: T, error?: string) => (error ? reject(new Error(error)) : resolve(result)));
  });
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseDay(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || isoDay(d) !== value ? null : d;
}

router.get("/urbanization/status", async (_req: Request, res: Response) => {
  if (!isConfigured()) {
    return res.json({ configured: false, ready: false });
  }
  try {
    await getEarthEngine();
    return res.json({ configured: true, ready: true });
  } catch (err) {
    logger.error({ err }, "Earth Engine initialization failed");
    return res.json({ configured: true, ready: false });
  }
});

router.get("/urbanization/tiles", analysisLimiter, async (req: Request, res: Response) => {
  const from = parseDay(req.query.fromDate);
  const to = parseDay(req.query.toDate);
  const threshold = Number(req.query.threshold ?? 0.15);

  if (!from || !to) {
    return res.status(400).json({ error: "invalid_params", message: "fromDate and toDate must be YYYY-MM-DD." });
  }
  if (isoDay(from) < EARLIEST_FROM_DATE) {
    return res.status(400).json({ error: "invalid_params", message: `fromDate must be on or after ${EARLIEST_FROM_DATE}.` });
  }
  if (to.getTime() > Date.now()) {
    return res.status(400).json({ error: "invalid_params", message: "toDate cannot be in the future." });
  }
  if ((to.getTime() - from.getTime()) / DAY_MS < MIN_GAP_DAYS) {
    return res.status(400).json({ error: "invalid_params", message: `Dates must be at least ${MIN_GAP_DAYS} days apart.` });
  }
  if (!Number.isFinite(threshold) || threshold < MIN_THRESHOLD || threshold > MAX_THRESHOLD) {
    return res.status(400).json({
      error: "invalid_params",
      message: `threshold must be between ${MIN_THRESHOLD} and ${MAX_THRESHOLD}.`,
    });
  }

  if (!isConfigured()) {
    return res.status(503).json({ error: "not_configured", message: "Earth Engine is not configured on this server." });
  }

  const cacheKey = `${isoDay(from)}::${isoDay(to)}::${threshold}`;
  const cached = tileCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.result);
  }

  let ee: any;
  try {
    ee = await getEarthEngine();
  } catch (err) {
    if (err instanceof NotConfiguredError) {
      return res.status(503).json({ error: "not_configured", message: err.message });
    }
    logger.error({ err }, "Earth Engine initialization failed");
    return res.status(503).json({ error: "ee_unavailable", message: "Could not connect to Earth Engine." });
  }

  try {
    const aoi = ee
      .FeatureCollection(AOI_COLLECTION)
      .filter(ee.Filter.and(ee.Filter.eq("ADM0_NAME", "India"), ee.Filter.eq("ADM2_NAME", AOI_DISTRICT)));
    const aoiGeometry = aoi.geometry();

    const window = (center: Date) => ({
      start: isoDay(new Date(center.getTime() - HALF_WINDOW_DAYS * DAY_MS)),
      end: isoDay(new Date(center.getTime() + HALF_WINDOW_DAYS * DAY_MS)),
    });
    const baselineWindow = window(from);
    const recentWindow = window(to);

    const maskClouds = (image: any) => {
      const scl = image.select("SCL");
      let keep = scl.neq(SCL_MASKED[0]);
      for (const cls of SCL_MASKED.slice(1)) keep = keep.and(scl.neq(cls));
      return image.updateMask(keep).divide(10000);
    };

    const scenes = (w: { start: string; end: string }) =>
      ee
        .ImageCollection(S2_COLLECTION)
        .filterDate(w.start, w.end)
        .filterBounds(aoiGeometry)
        .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", MAX_CLOUDY_PIXEL_PERCENT));

    const baselineScenes = scenes(baselineWindow);
    const recentScenes = scenes(recentWindow);
    const [baselineCount, recentCount] = await Promise.all([
      getInfo<number>(baselineScenes.size()),
      getInfo<number>(recentScenes.size()),
    ]);
    if (baselineCount === 0 || recentCount === 0) {
      return res.status(422).json({
        error: "no_scenes",
        message:
          `No usable Sentinel-2 scenes (under ${MAX_CLOUDY_PIXEL_PERCENT}% cloud) within ±${HALF_WINDOW_DAYS} days of ` +
          `${baselineCount === 0 ? isoDay(from) : isoDay(to)}. Try a dry-season date (Nov–May).`,
      });
    }

    const composite = (col: any) =>
      col.map(maskClouds).select(["B2", "B3", "B4", "B8", "B11"]).median().clip(aoiGeometry);
    const baseline = composite(baselineScenes);
    const recent = composite(recentScenes);

    const ndbiBaseline = baseline.normalizedDifference(["B11", "B8"]);
    const ndbiRecent = recent.normalizedDifference(["B11", "B8"]);

    const gain = ndbiRecent
      .subtract(ndbiBaseline)
      .gt(threshold)
      .and(ndbiRecent.gt(0))
      .focal_min(CLEANING_RADIUS_M, "circle", "meters")
      .focal_max(CLEANING_RADIUS_M, "circle", "meters");

    // What the land was BEFORE: most common Dynamic World label in the baseline window.
    const landCoverBefore = ee
      .ImageCollection(DW_COLLECTION)
      .filterDate(baselineWindow.start, baselineWindow.end)
      .filterBounds(aoiGeometry)
      .select("label")
      .mode()
      .clip(aoiGeometry);
    let wasNatural = landCoverBefore.eq(DW_LABEL[NATURAL_COVER[0]]);
    for (const cls of NATURAL_COVER.slice(1)) wasNatural = wasNatural.or(landCoverBefore.eq(DW_LABEL[cls]));
    const gainOnNatural = gain.and(wasNatural);

    const rgbVis = { bands: ["B4", "B3", "B2"], min: 0, max: 0.3 };
    const [baselineUrl, recentUrl, gainUrl, gainOnNaturalUrl] = await Promise.all([
      getMapUrl(baseline, rgbVis),
      getMapUrl(recent, rgbVis),
      getMapUrl(gain.selfMask(), { palette: ["facc15"] }),
      getMapUrl(gainOnNatural.selfMask(), { palette: ["f97316"] }),
    ]);

    const areas = await getInfo<{ gain?: number; gain_natural?: number }>(
      ee.Image.cat([gain.rename("gain"), gainOnNatural.rename("gain_natural")])
        .unmask(0)
        .multiply(ee.Image.pixelArea())
        .reduceRegion({
          reducer: ee.Reducer.sum(),
          geometry: aoiGeometry,
          scale: AREA_SCALE_M,
          maxPixels: 1e10,
          tileScale: 4,
        }),
    );

    const payload = {
      tiles: {
        baseline: baselineUrl,
        recent: recentUrl,
        gain: gainUrl,
        gainOnNaturalCover: gainOnNaturalUrl,
      },
      stats: {
        gainSqKm: +((areas.gain ?? 0) / 1e6).toFixed(2),
        gainOnNaturalCoverSqKm: +((areas.gain_natural ?? 0) / 1e6).toFixed(2),
        fromDate: isoDay(from),
        toDate: isoDay(to),
        threshold,
      },
      method: {
        satellite: S2_COLLECTION,
        landCover: DW_COLLECTION,
        area: `${AOI_COLLECTION}, ADM2_NAME = ${AOI_DISTRICT}`,
        baselineWindow,
        recentWindow,
        scenes: { baseline: baselineCount, recent: recentCount },
        maxCloudyPixelPercent: MAX_CLOUDY_PIXEL_PERCENT,
        areaScaleM: AREA_SCALE_M,
        naturalCoverClasses: NATURAL_COVER,
        validated: false,
      },
    };

    tileCache.set(cacheKey, { result: payload, expiresAt: Date.now() + CACHE_TTL_MS });
    return res.json(payload);
  } catch (err) {
    logger.error({ err }, "Earth Engine analysis failed");
    return res.status(502).json({ error: "ee_error", message: (err as Error).message });
  }
});

export default router;
