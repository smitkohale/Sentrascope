import { useState, useRef, useCallback, useEffect, useMemo, memo } from "react";
import { Link } from "wouter";
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Wind, Flame, Sun, ChevronDown, Search, Building2, Loader2, Info } from "lucide-react";

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const MAX_FIRE_POINTS = 5000;
const FIRE_DAYS = 7;

/* ─── Regions ─────────────────────────────────────────────────── */

type BBox = [number, number, number, number]; // [latMin, latMax, lonMin, lonMax]

interface Region {
  id: string;
  name: string;
  lat: number;
  lon: number;
  zoom: number;
  /** Rough rectangle used to filter fire detections. Not the state border. */
  bbox: BBox | null;
}

const INDIA: Region = { id: "IN", name: "India", lat: 22.5937, lon: 78.9629, zoom: 5, bbox: null };

const STATES: Region[] = [
  { id: "IN-AN", name: "Andaman & Nicobar",    lat: 11.7401, lon: 92.6586, zoom: 9,  bbox: [6.75, 13.7, 92.2, 93.9] },
  { id: "IN-AP", name: "Andhra Pradesh",       lat: 15.9129, lon: 79.7400, zoom: 7,  bbox: [12.6, 19.9, 76.7, 84.8] },
  { id: "IN-AR", name: "Arunachal Pradesh",    lat: 28.2180, lon: 94.7278, zoom: 7,  bbox: [26.6, 29.5, 91.5, 97.4] },
  { id: "IN-AS", name: "Assam",                lat: 26.2006, lon: 92.9376, zoom: 7,  bbox: [24.1, 28.2, 89.7, 96.0] },
  { id: "IN-BR", name: "Bihar",                lat: 25.0961, lon: 85.3131, zoom: 7,  bbox: [24.3, 27.5, 83.3, 88.3] },
  { id: "IN-CH", name: "Chandigarh",           lat: 30.7333, lon: 76.7794, zoom: 12, bbox: [30.6, 30.9, 76.6, 76.9] },
  { id: "IN-CT", name: "Chhattisgarh",         lat: 21.2787, lon: 81.8661, zoom: 7,  bbox: [17.7, 24.1, 80.2, 84.4] },
  { id: "IN-DN", name: "Dadra & Nagar Haveli", lat: 20.1809, lon: 73.0169, zoom: 10, bbox: [20.0, 20.4, 72.8, 73.3] },
  { id: "IN-DD", name: "Daman & Diu",          lat: 20.4283, lon: 72.8397, zoom: 11, bbox: [20.3, 20.6, 72.7, 73.0] },
  { id: "IN-DL", name: "Delhi",                lat: 28.6139, lon: 77.2090, zoom: 11, bbox: [28.4, 28.9, 76.8, 77.4] },
  { id: "IN-GA", name: "Goa",                  lat: 15.2993, lon: 74.1240, zoom: 9,  bbox: [14.9, 15.8, 73.7, 74.4] },
  { id: "IN-GJ", name: "Gujarat",              lat: 22.2587, lon: 71.1924, zoom: 7,  bbox: [20.1, 24.7, 68.2, 74.5] },
  { id: "IN-HR", name: "Haryana",              lat: 29.0588, lon: 76.0856, zoom: 8,  bbox: [27.6, 30.9, 74.5, 77.6] },
  { id: "IN-HP", name: "Himachal Pradesh",     lat: 31.1048, lon: 77.1734, zoom: 8,  bbox: [30.2, 33.3, 75.6, 79.0] },
  { id: "IN-JK", name: "Jammu & Kashmir",      lat: 33.7782, lon: 76.5762, zoom: 7,  bbox: [32.3, 36.6, 73.7, 80.4] },
  { id: "IN-JH", name: "Jharkhand",            lat: 23.6102, lon: 85.2799, zoom: 7,  bbox: [21.9, 25.3, 83.3, 87.9] },
  { id: "IN-KA", name: "Karnataka",            lat: 15.3173, lon: 75.7139, zoom: 7,  bbox: [11.6, 18.4, 74.0, 78.6] },
  { id: "IN-KL", name: "Kerala",               lat: 10.8505, lon: 76.2711, zoom: 7,  bbox: [8.3, 12.8, 74.9, 77.4] },
  { id: "IN-LA", name: "Ladakh",               lat: 34.1526, lon: 77.5771, zoom: 7,  bbox: [32.0, 36.2, 76.3, 80.4] },
  { id: "IN-LD", name: "Lakshadweep",          lat: 10.5667, lon: 72.6417, zoom: 10, bbox: [8.0, 12.5, 71.8, 74.1] },
  { id: "IN-MP", name: "Madhya Pradesh",       lat: 22.9734, lon: 78.6569, zoom: 7,  bbox: [21.1, 26.9, 74.0, 82.8] },
  { id: "IN-MH", name: "Maharashtra",          lat: 19.7515, lon: 75.7139, zoom: 7,  bbox: [15.6, 22.0, 72.6, 80.9] },
  { id: "IN-MN", name: "Manipur",              lat: 24.6637, lon: 93.9063, zoom: 8,  bbox: [23.8, 25.7, 93.0, 94.8] },
  { id: "IN-ML", name: "Meghalaya",            lat: 25.4670, lon: 91.3662, zoom: 8,  bbox: [25.0, 26.1, 89.8, 92.8] },
  { id: "IN-MZ", name: "Mizoram",              lat: 23.1645, lon: 92.9376, zoom: 8,  bbox: [21.9, 24.5, 92.3, 93.5] },
  { id: "IN-NL", name: "Nagaland",             lat: 26.1584, lon: 94.5624, zoom: 8,  bbox: [25.2, 27.0, 93.3, 95.2] },
  { id: "IN-OR", name: "Odisha",               lat: 20.9517, lon: 85.0985, zoom: 7,  bbox: [17.8, 22.6, 81.4, 87.4] },
  { id: "IN-PY", name: "Puducherry",           lat: 11.9416, lon: 79.8083, zoom: 11, bbox: [11.7, 12.1, 79.6, 80.0] },
  { id: "IN-PB", name: "Punjab",               lat: 31.1471, lon: 75.3412, zoom: 7,  bbox: [29.5, 32.5, 73.9, 76.9] },
  { id: "IN-RJ", name: "Rajasthan",            lat: 27.0238, lon: 74.2179, zoom: 7,  bbox: [23.1, 30.2, 69.5, 78.3] },
  { id: "IN-SK", name: "Sikkim",               lat: 27.5330, lon: 88.5122, zoom: 9,  bbox: [27.1, 28.1, 88.0, 88.9] },
  { id: "IN-TN", name: "Tamil Nadu",           lat: 11.1271, lon: 78.6569, zoom: 7,  bbox: [8.1, 13.6, 76.2, 80.4] },
  { id: "IN-TG", name: "Telangana",            lat: 18.1124, lon: 79.0193, zoom: 8,  bbox: [15.8, 19.9, 77.3, 81.3] },
  { id: "IN-TR", name: "Tripura",              lat: 23.9408, lon: 91.9882, zoom: 8,  bbox: [22.9, 24.5, 91.2, 92.3] },
  { id: "IN-UP", name: "Uttar Pradesh",        lat: 26.8467, lon: 80.9462, zoom: 7,  bbox: [23.9, 30.4, 77.1, 84.7] },
  { id: "IN-UT", name: "Uttarakhand",          lat: 30.0668, lon: 79.0193, zoom: 8,  bbox: [28.7, 31.5, 77.6, 81.1] },
  { id: "IN-WB", name: "West Bengal",          lat: 22.9868, lon: 87.8550, zoom: 7,  bbox: [21.6, 27.2, 85.8, 89.9] },
];

const ALL_REGIONS = [INDIA, ...STATES];

/* ─── Data types ──────────────────────────────────────────────── */

type Layer = "air" | "fires" | "uv";
type LoadStatus = "idle" | "loading" | "ok" | "empty" | "not_configured" | "error";

interface LoadState<T> {
  status: LoadStatus;
  data?: T;
  message?: string;
}

interface AirReading {
  aqi: number;
  station: string;
  url?: string;
  geo?: [number, number];
  time?: string;
  dominentpol?: string;
  attributions: { name: string; url?: string }[];
}

interface Hotspot {
  latitude: number;
  longitude: number;
  frp?: number;
  confidence?: string;
  acq_date?: string;
  acq_time?: string;
  satellite?: string;
  instrument?: string;
  daynight?: string;
}

interface FiresData {
  source: string;
  dayRange: number;
  fetchedAt?: string;
  hotspots: Hotspot[];
}

interface UvReading {
  current: number;
  todayMax?: number;
  time: string;
  lat: number;
  lon: number;
}

interface Center { lat: number; lon: number }

/* ─── Scales ──────────────────────────────────────────────────── */

interface Category { max: number; label: string; color: string }

// US EPA AQI categories (WAQI publishes AQI on this scale).
const AQI_CATEGORIES: Category[] = [
  { max: 50, label: "Good", color: "#10b981" },
  { max: 100, label: "Moderate", color: "#facc15" },
  { max: 150, label: "Unhealthy for sensitive groups", color: "#f97316" },
  { max: 200, label: "Unhealthy", color: "#ef4444" },
  { max: 300, label: "Very unhealthy", color: "#a855f7" },
  { max: Infinity, label: "Hazardous", color: "#be123c" },
];

// WHO UV index categories, applied to the rounded index.
const UV_CATEGORIES: Category[] = [
  { max: 2, label: "Low", color: "#10b981" },
  { max: 5, label: "Moderate", color: "#facc15" },
  { max: 7, label: "High", color: "#f97316" },
  { max: 10, label: "Very high", color: "#ef4444" },
  { max: Infinity, label: "Extreme", color: "#a855f7" },
];

// Fire radiative power (MW) buckets used to colour detections.
const FRP_CATEGORIES: Category[] = [
  { max: 10, label: "< 10 MW", color: "#facc15" },
  { max: 50, label: "10–50 MW", color: "#f97316" },
  { max: Infinity, label: "≥ 50 MW", color: "#ef4444" },
];

function categorize(value: number, scale: Category[]): Category {
  return scale.find(c => value <= c.max) ?? scale[scale.length - 1];
}

/* ─── Helpers ─────────────────────────────────────────────────── */

function distanceKm(a: Center, b: Center): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function inBBox(h: Hotspot, [latMin, latMax, lonMin, lonMax]: BBox): boolean {
  return h.latitude >= latMin && h.latitude <= latMax && h.longitude >= lonMin && h.longitude <= lonMax;
}

/** FIRMS gives acq_date "YYYY-MM-DD" and acq_time "HHMM" in UTC. */
function fireTimeKey(h: Hotspot): string | null {
  if (!h.acq_date || !h.acq_time) return null;
  return `${h.acq_date} ${h.acq_time.padStart(4, "0")}`;
}

function formatFireTime(key: string): string {
  return `${key.slice(0, 10)} ${key.slice(11, 13)}:${key.slice(13, 15)} UTC`;
}

/** "2026-11-30T13:00:00+05:30" -> "2026-11-30 13:00 (UTC+05:30)"; leaves other formats readable. */
function formatStationTime(t: string): string {
  const m = t.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?(Z|[+-]\d{2}:\d{2})?$/);
  if (!m) return t;
  const [, day, hm, tz] = m;
  if (!tz) return `${day} ${hm} (station local time)`;
  return `${day} ${hm} (UTC${tz === "Z" ? "" : tz})`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function formatPollutant(p?: string): string | undefined {
  if (!p) return undefined;
  const names: Record<string, string> = { pm25: "PM2.5", pm10: "PM10", o3: "Ozone", no2: "NO₂", so2: "SO₂", co: "CO" };
  return names[p.toLowerCase()] ?? p;
}

async function getJson(url: string, signal: AbortSignal): Promise<{ ok: boolean; status: number; body: any }> {
  const res = await fetch(url, { signal });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON error page; leave body empty.
  }
  return { ok: res.ok, status: res.status, body };
}

function failure<T>(status: number, body: any, fallback: string): LoadState<T> {
  if (body?.error === "not_configured") return { status: "not_configured", message: body.message };
  if (status === 404) return { status: "empty", message: body?.message ?? fallback };
  return { status: "error", message: body?.message ?? `${fallback} (HTTP ${status})` };
}

function isAbort(e: unknown): boolean {
  return (e as Error)?.name === "AbortError";
}

/* ─── Map helpers ─────────────────────────────────────────────── */

function MapEvents({ onCenterChange, jumpTarget, onJumped }: {
  onCenterChange: (c: Center) => void;
  jumpTarget: Region | null;
  onJumped: () => void;
}) {
  const map = useMap();
  const timer = useRef<number | undefined>(undefined);

  useMapEvents({
    moveend: () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const c = map.getCenter();
        // Round to ~1 km so tiny pans don't trigger new requests.
        onCenterChange({ lat: +c.lat.toFixed(2), lon: +c.lng.toFixed(2) });
      }, 400);
    },
  });

  useEffect(() => {
    if (!jumpTarget) return;
    map.setView([jumpTarget.lat, jumpTarget.lon], jumpTarget.zoom, { animate: true });
    onJumped();
  }, [jumpTarget, map, onJumped]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return null;
}

/** Draws fire detections on a canvas layer; thousands of SVG/React markers would be slow. */
function FireLayer({ hotspots }: { hotspots: Hotspot[] }) {
  const map = useMap();

  useEffect(() => {
    const renderer = L.canvas({ padding: 0.5 });
    const group = L.layerGroup();
    for (const h of hotspots) {
      const cat = h.frp !== undefined ? categorize(h.frp, FRP_CATEGORIES) : FRP_CATEGORIES[0];
      const time = fireTimeKey(h);
      const lines = [
        `<b>Fire detection</b>`,
        time ? escapeHtml(formatFireTime(time)) : null,
        h.frp !== undefined ? `FRP: ${h.frp.toFixed(1)} MW` : null,
        h.confidence ? `Confidence: ${escapeHtml(h.confidence)}` : null,
        h.instrument || h.satellite ? escapeHtml([h.instrument, h.satellite].filter(Boolean).join(" · ")) : null,
      ].filter(Boolean);
      L.circleMarker([h.latitude, h.longitude], {
        renderer,
        radius: h.frp !== undefined && h.frp >= 50 ? 5 : 3.5,
        color: cat.color,
        weight: 1,
        fillColor: cat.color,
        fillOpacity: 0.75,
      })
        .bindTooltip(lines.join("<br/>"), { direction: "top", sticky: true })
        .addTo(group);
    }
    group.addTo(map);
    return () => { group.remove(); };
  }, [map, hotspots]);

  return null;
}

/* ─── Region dropdown ─────────────────────────────────────────── */

interface RegionDropdownProps { selected: Region; onSelect: (r: Region) => void; onOpenChange?: (open: boolean) => void }

const RegionDropdown = memo(function RegionDropdown({ selected, onSelect, onOpenChange }: RegionDropdownProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { onOpenChange?.(open); }, [open, onOpenChange]);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return q ? ALL_REGIONS.filter(r => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)) : ALL_REGIONS;
  }, [search]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="glass-panel flex items-center gap-3 px-4 py-2 rounded-xl cursor-pointer transition-[border-color] duration-200 border border-sky-400/20 hover:border-sky-400/40 min-w-[180px]"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="text-[11px] font-bold text-white flex-1 text-left truncate">{selected.name}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-sky-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-full right-0 mt-2 w-72 glass-panel rounded-2xl shadow-2xl z-50 overflow-hidden border border-sky-400/20"
          style={{ animation: "slideDown 0.2s cubic-bezier(0.16,1,0.3,1)" }}>
          <div className="p-3 border-b border-white/10">
            <div className="flex items-center gap-2 bg-white/5 rounded-xl px-3 py-2 border border-white/10">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Search state…"
                className="bg-transparent text-white text-[12px] outline-none placeholder:text-slate-600 w-full" />
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto py-1" role="listbox" style={{ scrollbarWidth: "thin", scrollbarColor: "#1e293b transparent" }}>
            {filtered.length === 0 && <div className="px-4 py-3 text-[11px] text-slate-500 text-center">No results</div>}
            {filtered.map(r => {
              const isActive = r.id === selected.id;
              return (
                <button key={r.id} role="option" aria-selected={isActive}
                  onClick={() => { onSelect(r); setOpen(false); setSearch(""); }}
                  className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-left transition-colors ${isActive ? "bg-sky-400/15 text-sky-400" : "text-slate-300 hover:bg-white/5 hover:text-white"} ${r.bbox === null ? "border-b border-white/10 mb-1" : ""}`}>
                  <span className="text-[9px] font-mono text-slate-600 w-12">{r.id}</span>
                  <span className="text-[12px] font-semibold">{r.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

/* ─── Main dashboard ──────────────────────────────────────────── */

const LAYERS: { id: Layer; label: string; sub: string; icon: React.ReactNode; colorCls: string; key: string }[] = [
  { id: "air",   label: "Air quality",  sub: "WAQI · nearest station", icon: <Wind className="w-5 h-5" />,  colorCls: "bg-emerald-500/10 text-emerald-400", key: "1" },
  { id: "fires", label: "Active fires", sub: `NASA FIRMS · ${FIRE_DAYS} days`, icon: <Flame className="w-5 h-5" />, colorCls: "bg-orange-500/10 text-orange-400",   key: "2" },
  { id: "uv",    label: "UV index",     sub: "Open-Meteo · model",     icon: <Sun className="w-5 h-5" />,   colorCls: "bg-yellow-500/10 text-yellow-400",   key: "3" },
];

export function Dashboard() {
  const [region, setRegion] = useState<Region>(INDIA);
  const [center, setCenter] = useState<Center>({ lat: INDIA.lat, lon: INDIA.lon });
  const [jumpTarget, setJumpTarget] = useState<Region | null>(null);
  const [layer, setLayer] = useState<Layer | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [air, setAir] = useState<LoadState<AirReading>>({ status: "idle" });
  const [fires, setFires] = useState<LoadState<FiresData>>({ status: "idle" });
  const [uv, setUv] = useState<LoadState<UvReading>>({ status: "idle" });

  const handleRegionSelect = useCallback((r: Region) => {
    setRegion(r);
    setJumpTarget(r);
  }, []);
  const clearJump = useCallback(() => setJumpTarget(null), []);
  const toggleLayer = useCallback((l: Layer) => setLayer(prev => (prev === l ? null : l)), []);

  /* Air quality: nearest WAQI station to the map centre. */
  useEffect(() => {
    if (layer !== "air") return;
    const ctrl = new AbortController();
    setAir(prev => ({ ...prev, status: "loading" }));
    getJson(`${API_BASE}/api/air-quality?lat=${center.lat}&lon=${center.lon}`, ctrl.signal)
      .then(({ ok, status, body }) => {
        if (!ok) { setAir(failure(status, body, "Air quality request failed")); return; }
        const d = body.data;
        setAir({
          status: "ok",
          data: {
            aqi: d.aqi,
            station: d.station ?? d.city,
            url: d.url,
            geo: d.geo,
            time: d.time,
            dominentpol: d.dominentpol,
            attributions: Array.isArray(d.attributions) ? d.attributions : [],
          },
        });
      })
      .catch(e => { if (!isAbort(e)) setAir({ status: "error", message: "Could not reach the SentraScope API." }); });
    return () => ctrl.abort();
  }, [layer, center.lat, center.lon]);

  /* Fires: fetched once per visit, filtered client-side by region. Retried on the next toggle if it fails. */
  const firesRequested = useRef(false);
  useEffect(() => {
    if (layer !== "fires" || firesRequested.current) return;
    firesRequested.current = true;
    setFires({ status: "loading" });
    getJson(`${API_BASE}/api/thermal/fires?dayRange=${FIRE_DAYS}`, new AbortController().signal)
      .then(({ ok, status, body }) => {
        if (!ok) {
          firesRequested.current = false;
          setFires(failure(status, body, "Fire data request failed"));
          return;
        }
        setFires({ status: "ok", data: { source: body.source, dayRange: body.dayRange ?? FIRE_DAYS, fetchedAt: body.fetchedAt, hotspots: body.hotspots ?? [] } });
      })
      .catch(() => {
        firesRequested.current = false;
        setFires({ status: "error", message: "Could not reach the SentraScope API." });
      });
  }, [layer]);

  /* UV: Open-Meteo model value at the map centre (called directly; no key needed). */
  useEffect(() => {
    if (layer !== "uv") return;
    const ctrl = new AbortController();
    setUv(prev => ({ ...prev, status: "loading" }));
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${center.lat}&longitude=${center.lon}` +
      `&current=uv_index&daily=uv_index_max&timezone=Asia%2FKolkata&forecast_days=1`;
    getJson(url, ctrl.signal)
      .then(({ ok, status, body }) => {
        const current = body?.current?.uv_index;
        if (!ok || typeof current !== "number") {
          setUv({ status: "error", message: body?.reason ?? `Open-Meteo request failed (HTTP ${status})` });
          return;
        }
        const max = body?.daily?.uv_index_max?.[0];
        setUv({
          status: "ok",
          data: { current, todayMax: typeof max === "number" ? max : undefined, time: body.current.time, lat: center.lat, lon: center.lon },
        });
      })
      .catch(e => { if (!isAbort(e)) setUv({ status: "error", message: "Could not reach Open-Meteo." }); });
    return () => ctrl.abort();
  }, [layer, center.lat, center.lon]);

  /* Fires inside the selected region (bounding-box approximation for states). */
  const regionFires = useMemo(() => {
    if (fires.status !== "ok" || !fires.data) return null;
    const list = region.bbox ? fires.data.hotspots.filter(h => inBBox(h, region.bbox!)) : fires.data.hotspots;
    let latest: string | null = null;
    for (const h of list) {
      const t = fireTimeKey(h);
      if (t && (!latest || t > latest)) latest = t;
    }
    const shown = list.length > MAX_FIRE_POINTS
      ? [...list].sort((a, b) => (b.frp ?? 0) - (a.frp ?? 0)).slice(0, MAX_FIRE_POINTS)
      : list;
    return { count: list.length, latest, shown };
  }, [fires, region]);

  /* Keyboard: 1–3 toggle layers, Esc closes. */
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "1") toggleLayer("air");
      else if (e.key === "2") toggleLayer("fires");
      else if (e.key === "3") toggleLayer("uv");
      else if (e.key === "Escape") setLayer(null);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [toggleLayer]);

  const panelProps = { layer, region, center, air, fires, regionFires, uv };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#020617]" style={{ fontFamily: "'Inter', sans-serif" }}>
      <MapContainer
        center={[INDIA.lat, INDIA.lon]}
        zoom={INDIA.zoom}
        zoomControl={false}
        preferCanvas
        style={{ height: "100vh", width: "100vw", zIndex: 0 }}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        />
        <MapEvents onCenterChange={setCenter} jumpTarget={jumpTarget} onJumped={clearJump} />

        {layer === "air" && air.data?.geo && (
          <>
            <Polyline
              positions={[[center.lat, center.lon], air.data.geo]}
              pathOptions={{ color: "#94a3b8", weight: 1, dashArray: "4,6", opacity: 0.7 }}
            />
            <CircleMarker
              center={air.data.geo}
              radius={9}
              pathOptions={{ color: "#020617", weight: 2, fillColor: categorize(air.data.aqi, AQI_CATEGORIES).color, fillOpacity: 0.95 }}
            >
              <Tooltip direction="top" offset={[0, -8]} permanent>
                AQI {air.data.aqi} · {air.data.station}
              </Tooltip>
            </CircleMarker>
          </>
        )}

        {layer === "fires" && regionFires && <FireLayer hotspots={regionFires.shown} />}

        {layer === "uv" && uv.data && (
          <CircleMarker
            center={[uv.data.lat, uv.data.lon]}
            radius={9}
            pathOptions={{ color: "#020617", weight: 2, fillColor: categorize(Math.round(uv.data.current), UV_CATEGORIES).color, fillOpacity: 0.95 }}
          >
            <Tooltip direction="top" offset={[0, -8]} permanent>
              UV {uv.data.current.toFixed(1)} (model)
            </Tooltip>
          </CircleMarker>
        )}
      </MapContainer>

      {/* ── Top bar ── */}
      <div className="fixed top-3 sm:top-5 left-3 sm:left-5 right-3 sm:right-5 z-20 pointer-events-none">
        <div className="flex items-center gap-2 sm:gap-3 pointer-events-auto rounded-xl sm:rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 shadow-2xl"
          style={{ background: "rgba(2,6,23,0.82)", backdropFilter: "blur(20px)", border: "1px solid rgba(255,255,255,0.08)" }}>
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 no-underline shrink-0">
            <img src="/logo.svg" alt="SentraScope" className="w-6 h-6 sm:w-7 sm:h-7 rounded-full object-cover" />
            <span className="text-xs sm:text-sm font-black tracking-tight text-white uppercase hidden sm:block">SentraScope</span>
          </Link>

          <div className="w-px h-5 bg-white/10 mx-0.5 sm:mx-1 shrink-0" />

          <nav className="hidden sm:flex items-center gap-0.5 flex-1">
            <Link href="/dashboard" className="px-3 py-1.5 text-[10px] font-bold text-white uppercase tracking-widest bg-white/5 rounded-lg no-underline">Dashboard</Link>
            <Link href="/about" className="px-3 py-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:text-white hover:bg-white/5 rounded-lg transition-[color,background-color] duration-150 no-underline">About</Link>
            <div className="w-px h-4 bg-white/10 mx-1 sm:mx-2 shrink-0" />
            <Link href="/urbanization"
              className="px-3 py-1.5 text-[10px] font-bold flex items-center gap-1.5 rounded-lg transition-[background-color] duration-150 no-underline hover:bg-red-500/10 whitespace-nowrap"
              style={{ color: "#ef4444", border: "1px solid rgba(239,68,68,0.2)" }}>
              <Building2 className="w-3 h-3 shrink-0" />
              <span className="hidden lg:inline">Urban growth</span>
            </Link>
          </nav>

          <div className="flex-1 sm:hidden" />

          <RegionDropdown selected={region} onSelect={handleRegionSelect} onOpenChange={setDropdownOpen} />

          <button onClick={() => setSidebarOpen(o => !o)} aria-label="Toggle layers"
            className="md:hidden ml-1 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors shrink-0">
            <ChevronDown className={`w-4 h-4 ${sidebarOpen ? "rotate-90" : "-rotate-90"}`} />
          </button>
        </div>
      </div>

      {/* ── Left sidebar ── */}
      {sidebarOpen && <div className="md:hidden fixed inset-0 z-[19] bg-black/50" onClick={() => setSidebarOpen(false)} />}

      <div className={`
        fixed top-[72px] sm:top-[80px] bottom-0 w-72 flex flex-col gap-2 z-[21] overflow-y-auto
        transition-transform duration-300 ease-in-out
        md:left-5 md:bottom-24 md:top-[88px] md:translate-x-0 md:pb-0
        ${sidebarOpen ? "left-3 translate-x-0 pb-24" : "-translate-x-full left-3 md:translate-x-0"}
      `} style={{ scrollbarWidth: "thin", scrollbarColor: "#1e293b transparent" }}>
        <div className="glass-panel rounded-2xl p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between px-1 mb-1">
            <h2 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Layers</h2>
            <span className="text-[8px] font-mono text-slate-600">KEYS [1]–[3]</span>
          </div>

          <div className="p-3 rounded-xl mb-1 border border-sky-400/10 bg-white/5">
            <p className="text-[8px] text-slate-500 font-black uppercase tracking-[0.2em] mb-1.5">Region</p>
            <p className="text-sm font-bold text-white leading-tight">{region.name}</p>
            <p className="text-[10px] text-slate-400 mt-2 leading-snug">
              Air and UV are read at the map centre ({center.lat.toFixed(2)}°N, {center.lon.toFixed(2)}°E).
              Fires are counted {region.bbox ? "inside this state's rough bounding box" : "across India"}.
            </p>
          </div>

          {LAYERS.map(l => (
            <button key={l.id}
              onClick={() => { toggleLayer(l.id); setSidebarOpen(false); }}
              aria-pressed={layer === l.id}
              className={`p-3.5 rounded-xl text-left transition-[transform,background-color,border-color] duration-300 cursor-pointer border-l-[3px] hover:bg-white/5 ${layer === l.id ? "bg-sky-400/10 border-l-sky-400 translate-x-1" : "border-l-transparent bg-white/[0.02]"}`}>
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${l.colorCls}`}>{l.icon}</div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] text-slate-400 uppercase font-bold">{l.sub}</p>
                  <p className="text-sm font-bold text-white">{l.label}</p>
                </div>
                <span className="text-[8px] font-mono px-1.5 py-0.5 rounded border border-white/10 text-slate-500 bg-white/5 shrink-0">[{l.key}]</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* ── Legend ── */}
      {layer && (
        <div className="hidden md:block fixed bottom-8 z-20 glass-panel shadow-2xl rounded-xl px-4 py-3" style={{ left: "300px" }}>
          <Legend layer={layer} />
        </div>
      )}

      {/* ── Data panel (desktop) ── */}
      {layer && (
        <div className="hidden md:block fixed right-5 top-[88px] w-80 z-20">
          <div className="glass-panel p-6 rounded-2xl shadow-2xl" style={{ animation: "slideUp 0.35s cubic-bezier(0.16,1,0.3,1)" }}>
            <DataPanel {...panelProps} />
          </div>
        </div>
      )}

      {/* ── Hint when nothing is selected ── */}
      {!layer && (
        <div className="hidden md:block fixed right-5 bottom-10 w-72 z-20 transition-[opacity] duration-200"
          style={{ opacity: dropdownOpen ? 0 : 0.75, pointerEvents: dropdownOpen ? "none" : "auto" }}>
          <div className="glass-panel p-5 rounded-2xl shadow-2xl text-center">
            <p className="text-[12px] text-slate-300 leading-relaxed">
              Pick a layer to load live data. Each value shows its source and when it was measured; if a source
              doesn't answer, you'll see "No data".
            </p>
            <p className="font-mono text-[9px] text-slate-600 mt-3 tracking-wider">KEYS [1] [2] [3] · [ESC] TO CLOSE</p>
          </div>
        </div>
      )}

      {/* ── Mobile bottom sheet ── */}
      <div className={`md:hidden fixed bottom-0 left-0 right-0 z-[22] glass-panel rounded-t-2xl transition-transform duration-500 ${layer ? "translate-y-0 pointer-events-auto" : "translate-y-full pointer-events-none"}`}
        style={{ maxHeight: "55vh", overflowY: "auto" }}>
        {layer && (
          <div className="p-4">
            <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-4" />
            <DataPanel {...panelProps} />
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Legend ──────────────────────────────────────────────────── */

function Legend({ layer }: { layer: Layer }) {
  const config = {
    air: { title: "AQI (US EPA scale)", scale: AQI_CATEGORIES, range: (c: Category, prev: number) => (c.max === Infinity ? `${prev + 1}+` : `${prev === -1 ? 0 : prev + 1}–${c.max}`) },
    uv: { title: "UV index (WHO)", scale: UV_CATEGORIES, range: (c: Category, prev: number) => (c.max === Infinity ? `${prev + 1}+` : `${prev === -1 ? 0 : prev + 1}–${c.max}`) },
    fires: { title: "Fire radiative power", scale: FRP_CATEGORIES, range: (c: Category) => c.label },
  }[layer];

  return (
    <div>
      <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-2">{config.title}</p>
      <div className="flex flex-col gap-1">
        {config.scale.map((c, i) => (
          <div key={c.label} className="flex items-center gap-2 text-[10px] text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color }} />
            <span className="font-mono text-slate-400 w-14">{config.range(c, i === 0 ? -1 : config.scale[i - 1].max)}</span>
            {layer !== "fires" && <span>{c.label}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Data panel ──────────────────────────────────────────────── */

interface DataPanelProps {
  layer: Layer | null;
  region: Region;
  center: Center;
  air: LoadState<AirReading>;
  fires: LoadState<FiresData>;
  regionFires: { count: number; latest: string | null; shown: Hotspot[] } | null;
  uv: LoadState<UvReading>;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 border-b border-white/5 last:border-0">
      <span className="text-[10px] uppercase tracking-wider text-slate-500 shrink-0 pt-0.5">{label}</span>
      <span className="text-[12px] text-slate-200 text-right">{children}</span>
    </div>
  );
}

function StatusMessage<T>({ state, what }: { state: LoadState<T>; what: string }) {
  if (state.status === "loading" && !state.data) {
    return <p className="flex items-center gap-2 text-sm text-slate-300"><Loader2 className="w-4 h-4 animate-spin" /> Loading {what}…</p>;
  }
  if (state.status === "not_configured") {
    return (
      <div className="text-sm text-slate-300 leading-relaxed">
        <p className="text-4xl font-black font-mono text-slate-500 mb-2">No data</p>
        <p>{state.message ?? `This server has no API key for ${what}.`}</p>
        <p className="text-slate-500 text-xs mt-2">The README explains how to add the key.</p>
      </div>
    );
  }
  if (state.status === "empty" || state.status === "error") {
    return (
      <div className="text-sm text-slate-300 leading-relaxed">
        <p className="text-4xl font-black font-mono text-slate-500 mb-2">No data</p>
        <p>{state.message}</p>
      </div>
    );
  }
  return null;
}

function BigValue({ value, category, caption, updating }: { value: string; category?: Category; caption?: string; updating?: boolean }) {
  return (
    <div className="flex items-center gap-4 mb-4">
      <span className="text-5xl font-black font-mono tracking-tighter text-white">{value}</span>
      <div className="h-10 w-px bg-slate-800" />
      <div className="min-w-0">
        {category && <p className="text-sm font-bold leading-tight" style={{ color: category.color }}>{category.label}</p>}
        {!category && caption && <p className="text-sm text-slate-400 leading-tight">{caption}</p>}
        {updating && <p className="flex items-center gap-1 text-[10px] text-slate-500 mt-1"><Loader2 className="w-3 h-3 animate-spin" /> Updating</p>}
      </div>
    </div>
  );
}

function DataPanel({ layer, region, center, air, regionFires, fires, uv }: DataPanelProps) {
  if (layer === "air") {
    const d = air.data;
    const distance = d?.geo ? distanceKm(center, { lat: d.geo[0], lon: d.geo[1] }) : null;
    return (
      <>
        <PanelHeader icon={<Wind className="w-5 h-5 text-emerald-400" />} title="Air quality" subtitle="Nearest monitoring station to the map centre" />
        {d && air.status !== "error" && air.status !== "empty" && air.status !== "not_configured" ? (
          <>
            <BigValue value={String(d.aqi)} category={categorize(d.aqi, AQI_CATEGORIES)} updating={air.status === "loading"} />
            <Row label="Station">
              {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="hover:underline">{d.station}</a> : d.station}
            </Row>
            {distance !== null && <Row label="Distance">{distance < 1 ? "< 1" : Math.round(distance)} km from map centre</Row>}
            {d.time && <Row label="Measured">{formatStationTime(d.time)}</Row>}
            {d.dominentpol && <Row label="Main pollutant">{formatPollutant(d.dominentpol)}</Row>}
            <Row label="Scale">US EPA AQI (not India's NAQI)</Row>
            <SourceNote>
              Data via <a href="https://aqicn.org/" target="_blank" rel="noreferrer" className="underline">WAQI</a>
              {d.attributions.length > 0 && <> from {d.attributions.map(a => a.name).join(", ")}</>}.
            </SourceNote>
          </>
        ) : (
          <StatusMessage state={air} what="air quality" />
        )}
      </>
    );
  }

  if (layer === "fires") {
    return (
      <>
        <PanelHeader icon={<Flame className="w-5 h-5 text-orange-400" />} title="Active fire detections" subtitle={`NASA FIRMS · last ${FIRE_DAYS} days`} />
        {fires.status === "ok" && fires.data && regionFires ? (
          <>
            <BigValue value={regionFires.count.toLocaleString("en-IN")} caption={regionFires.count === 1 ? "detection" : "detections"} />
            <Row label="Area">{region.bbox ? `${region.name} (rough bounding box)` : "India"}</Row>
            <Row label="Latest">{regionFires.latest ? formatFireTime(regionFires.latest) : "None in this period"}</Row>
            <Row label="Satellite feed">{fires.data.source}</Row>
            {regionFires.count > MAX_FIRE_POINTS && (
              <Row label="On map">Strongest {MAX_FIRE_POINTS.toLocaleString("en-IN")} of {regionFires.count.toLocaleString("en-IN")}</Row>
            )}
            <SourceNote>
              Each point is a heat anomaly seen from orbit: usually a fire, but gas flares and industrial heat sources
              appear too. Fires under cloud or smoke are missed. Data:{" "}
              <a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noreferrer" className="underline">NASA FIRMS</a>.
            </SourceNote>
          </>
        ) : (
          <StatusMessage state={fires} what="fire data" />
        )}
      </>
    );
  }

  if (layer === "uv") {
    const d = uv.data;
    return (
      <>
        <PanelHeader icon={<Sun className="w-5 h-5 text-yellow-400" />} title="UV index" subtitle="Model estimate at the map centre" />
        {d && uv.status !== "error" ? (
          <>
            <BigValue value={d.current.toFixed(1)} category={categorize(Math.round(d.current), UV_CATEGORIES)} updating={uv.status === "loading"} />
            {d.todayMax !== undefined && <Row label="Today's peak">{d.todayMax.toFixed(1)}</Row>}
            <Row label="Valid for">{d.time.replace("T", " ")} IST</Row>
            <Row label="Location">{d.lat.toFixed(2)}°N, {d.lon.toFixed(2)}°E</Row>
            <SourceNote>
              From the <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline">Open-Meteo</a> forecast
              model (CC BY 4.0), not a ground sensor. UV is near zero at night.
            </SourceNote>
          </>
        ) : (
          <StatusMessage state={uv} what="UV data" />
        )}
      </>
    );
  }

  return null;
}

function PanelHeader({ icon, title, subtitle }: { icon: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="mb-4">
      <div className="flex justify-between items-start">
        <h3 className="text-lg font-bold tracking-tight text-white">{title}</h3>
        {icon}
      </div>
      <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500 mt-0.5">{subtitle}</p>
    </div>
  );
}

function SourceNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 text-[11px] text-slate-400 leading-relaxed mt-4 pt-3 border-t border-white/10">
      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
      <span>{children}</span>
    </p>
  );
}
