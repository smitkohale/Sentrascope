import { Router, type IRouter } from "express";
import { GetThermalFiresQueryParams, GetThermalFiresResponse } from "@workspace/api-zod";
import { thermalCache } from "../lib/api-cache.js";
import { logger } from "../lib/logger.js";
import { formatIssues } from "../lib/validation.js";

const router: IRouter = Router();

const TTL_MS = 30 * 60 * 1000;
const COUNTRY = "IND";
// Suomi NPP stopped producing data on 2026-11-02, so VIIRS on NOAA-20 is primary.
// The fallbacks are only tried if a request fails, never because a result is empty.
const DEFAULT_SOURCES = ["VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT", "MODIS_NRT"] as const;

/** Splits FIRMS CSV into rows keyed by header. FIRMS fields contain no quoted commas. */
function parseCsv(text: string): Record<string, string>[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(",");
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = values[i]?.trim() ?? "";
    });
    return row;
  });
}

function toNumber(v: string | undefined): number | undefined {
  if (v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Active fire detections inside India from NASA FIRMS (near-real-time).
 *
 * Uses the FIRMS country endpoint so results are India-only (a lat/lon
 * rectangle would also pick up detections in neighbouring countries).
 * A detection is a thermal anomaly: usually a fire, but it can also be a gas
 * flare or an industrial heat source.
 */
router.get("/thermal/fires", async (req, res) => {
  const mapKey = process.env.NASA_FIRMS_MAP_KEY;
  if (!mapKey) {
    res.status(503).json({
      error: "not_configured",
      message: "NASA_FIRMS_MAP_KEY is not configured on this server.",
    });
    return;
  }

  const parsed = GetThermalFiresQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_params", message: formatIssues(parsed.error) });
    return;
  }

  const { source, dayRange } = parsed.data;
  const days = dayRange ?? 1;
  const sourcesToTry: readonly string[] = source ? [source] : DEFAULT_SOURCES;

  const cacheKey = `${source ?? "auto"}:${days}`;
  const cached = thermalCache.get(cacheKey);
  if (cached) {
    res.setHeader("Cache-Control", `public, max-age=${Math.floor(TTL_MS / 1000)}`);
    res.setHeader("X-Cache", "HIT");
    res.json(cached);
    return;
  }

  let lastProblem = "no response";
  let csvText: string | null = null;
  let usedSource = sourcesToTry[0];

  for (const src of sourcesToTry) {
    const url = `https://firms.modaps.eosdis.nasa.gov/api/country/csv/${mapKey}/${src}/${COUNTRY}/${days}`;
    try {
      const response = await fetch(url);
      const text = await response.text();
      // FIRMS reports errors (bad key, bad source) as plain text, sometimes with HTTP 200.
      const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
      if (response.ok && firstLine.includes("latitude")) {
        csvText = text;
        usedSource = src;
        break;
      }
      lastProblem = `${src}: HTTP ${response.status} ${firstLine.slice(0, 120)}`;
    } catch (err) {
      lastProblem = `${src}: ${(err as Error).message}`;
    }
  }

  if (csvText === null) {
    logger.warn({ lastProblem }, "NASA FIRMS request failed");
    res.status(502).json({ error: "upstream_error", message: `NASA FIRMS request failed (${lastProblem}).` });
    return;
  }

  const hotspots = parseCsv(csvText)
    .map((row) => ({
      latitude: toNumber(row.latitude),
      longitude: toNumber(row.longitude),
      brightness: toNumber(row.bright_ti4 ?? row.brightness),
      frp: toNumber(row.frp),
      confidence: row.confidence || undefined,
      acq_date: row.acq_date || undefined,
      acq_time: row.acq_time || undefined,
      satellite: row.satellite || undefined,
      instrument: row.instrument || undefined,
      daynight: row.daynight || undefined,
    }))
    .filter((h): h is typeof h & { latitude: number; longitude: number } =>
      h.latitude !== undefined && h.longitude !== undefined,
    );

  const result = GetThermalFiresResponse.safeParse({
    count: hotspots.length,
    source: usedSource,
    country: COUNTRY,
    dayRange: days,
    fetchedAt: new Date().toISOString(),
    hotspots,
  });

  if (!result.success) {
    logger.warn({ issues: result.error.issues }, "thermal: unexpected FIRMS data");
    res.status(502).json({ error: "upstream_error", message: "NASA FIRMS returned data in an unexpected format." });
    return;
  }

  thermalCache.set(cacheKey, result.data, TTL_MS);
  res.setHeader("Cache-Control", `public, max-age=${Math.floor(TTL_MS / 1000)}`);
  res.setHeader("X-Cache", "MISS");
  res.json(result.data);
});

export default router;
