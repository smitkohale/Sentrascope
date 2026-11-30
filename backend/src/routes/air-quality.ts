import { Router, type IRouter } from "express";
import { Agent } from "undici";
import { GetAirQualityQueryParams, GetAirQualityResponse } from "@workspace/api-zod";
import { airQualityCache } from "../lib/api-cache.js";
import { logger } from "../lib/logger.js";
import { formatIssues } from "../lib/validation.js";

const router: IRouter = Router();
// Some hosts can't reach api.waqi.info over IPv6, so force IPv4.
const ipv4Agent = new Agent({ connect: { family: 4 } });

const TTL_MS = 10 * 60 * 1000;

type WaqiCity = { name?: string; url?: string; geo?: unknown };
type WaqiTime = { s?: string; iso?: string };
type WaqiData = {
  aqi?: unknown;
  city?: WaqiCity;
  dominentpol?: string;
  time?: WaqiTime;
  iaqi?: unknown;
  attributions?: unknown;
};

function toLatLon(geo: unknown): [number, number] | undefined {
  if (!Array.isArray(geo) || geo.length < 2) return undefined;
  const lat = Number(geo[0]);
  const lon = Number(geo[1]);
  return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : undefined;
}

/** Keeps only well-formed attribution entries so one odd entry can't fail the whole response. */
function toAttributions(raw: unknown): { name: string; url?: string }[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((a): a is { name: string; url?: unknown } => !!a && typeof (a as { name?: unknown }).name === "string")
    .map((a) => ({ name: a.name, url: typeof a.url === "string" ? a.url : undefined }));
}

/** Per-pollutant values, e.g. { pm25: { v: 57 } }; drops anything that isn't numeric. */
function toIaqi(raw: unknown): Record<string, { v: number }> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, { v: number }> = {};
  for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
    const v = (val as { v?: unknown } | null)?.v;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = { v };
  }
  return out;
}

/**
 * Nearest WAQI station to a point (or a named city).
 *
 * WAQI reports AQI on the US EPA scale, not India's NAQI, and the nearest
 * station can be far from the requested point, so the response includes the
 * station's own coordinates for the client to show the distance.
 */
router.get("/air-quality", async (req, res) => {
  const token = process.env.WAQI_API_TOKEN;
  if (!token) {
    res.status(503).json({
      error: "not_configured",
      message: "WAQI_API_TOKEN is not configured on this server.",
    });
    return;
  }

  const parsed = GetAirQualityQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid_params", message: formatIssues(parsed.error) });
    return;
  }

  const { city, lat, lon } = parsed.data;

  let url: string;
  let cacheKey: string;
  if (city) {
    cacheKey = `city:${city.toLowerCase()}`;
    url = `https://api.waqi.info/feed/${encodeURIComponent(city)}/?token=${token}`;
  } else if (lat !== undefined && lon !== undefined) {
    cacheKey = `geo:${lat.toFixed(2)}:${lon.toFixed(2)}`;
    url = `https://api.waqi.info/feed/geo:${lat};${lon}/?token=${token}`;
  } else {
    res.status(400).json({
      error: "invalid_params",
      message: "Provide either city, or both lat and lon.",
    });
    return;
  }

  const cached = airQualityCache.get(cacheKey);
  if (cached) {
    res.setHeader("Cache-Control", `public, max-age=${Math.floor(TTL_MS / 1000)}`);
    res.setHeader("X-Cache", "HIT");
    res.json(cached);
    return;
  }

  let json: { status?: string; data?: unknown };
  try {
    const response = await fetch(url, { dispatcher: ipv4Agent } as RequestInit);
    json = (await response.json()) as { status?: string; data?: unknown };
    if (!response.ok || json.status !== "ok") {
      res.status(502).json({
        error: "upstream_error",
        message: typeof json.data === "string" ? json.data : `WAQI returned HTTP ${response.status}`,
      });
      return;
    }
  } catch (err) {
    logger.error({ err }, "air-quality fetch error");
    res.status(502).json({ error: "fetch_error", message: "Could not reach WAQI." });
    return;
  }

  const d = (json.data ?? {}) as WaqiData;
  const stationName = d.city?.name;
  // WAQI uses "-" when a station has no current reading.
  const aqi = typeof d.aqi === "number" ? d.aqi : Number(d.aqi);
  if (!Number.isFinite(aqi)) {
    res.status(404).json({
      error: "no_reading",
      message: stationName
        ? `The nearest station (${stationName}) has no current reading.`
        : "No station with a current reading was found.",
    });
    return;
  }

  const result = GetAirQualityResponse.safeParse({
    status: "ok",
    data: {
      aqi,
      city: stationName || city || "Unknown station",
      station: stationName,
      url: d.city?.url,
      geo: toLatLon(d.city?.geo),
      dominentpol: d.dominentpol || undefined,
      time: d.time?.iso || d.time?.s,
      iaqi: toIaqi(d.iaqi),
      attributions: toAttributions(d.attributions),
    },
  });

  if (!result.success) {
    logger.warn({ issues: result.error.issues }, "air-quality: unexpected WAQI response shape");
    res.status(502).json({ error: "upstream_error", message: "WAQI returned data in an unexpected format." });
    return;
  }

  airQualityCache.set(cacheKey, result.data, TTL_MS);
  res.setHeader("Cache-Control", `public, max-age=${Math.floor(TTL_MS / 1000)}`);
  res.setHeader("X-Cache", "MISS");
  res.json(result.data);
});

export default router;
