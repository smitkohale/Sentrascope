import { useState, useEffect, useRef, type MutableRefObject } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  Satellite, Search, AlertTriangle, Info, KeyRound, CheckCircle2, RefreshCw,
  Columns2, Maximize2, Minimize2, Zap, FlaskConical, Map as MapIcon, Layers,
} from "lucide-react";
import { SiteNav, SiteFooter } from "@/components/SiteChrome";

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const NAGPUR_CENTER: [number, number] = [21.15, 79.09];
// Sentinel-2 surface reflectance coverage over India is dependable from 2019.
const EARLIEST_DATE = "2019-01-01";
const MIN_GAP_DAYS = 180;

const BASEMAP_DARK = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const BASEMAP_DARK_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
const BASEMAP_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const BASEMAP_IMAGERY_ATTR = "Base imagery &copy; Esri";
const S2_ATTR = "Contains modified Copernicus Sentinel data · Dynamic World (Google, NGS, WRI), CC BY 4.0";

interface AnalysisResult {
  tiles: { baseline: string; recent: string; gain: string; gainOnNaturalCover: string };
  stats: { gainSqKm: number; gainOnNaturalCoverSqKm: number; fromDate: string; toDate: string; threshold: number };
  method: {
    satellite: string;
    landCover: string;
    area: string;
    baselineWindow: { start: string; end: string };
    recentWindow: { start: string; end: string };
    scenes: { baseline: number; recent: number };
    maxCloudyPixelPercent: number;
    areaScaleM: number;
    naturalCoverClasses: string[];
    validated: boolean;
  };
}

type MapView = "gain" | "baseline" | "recent" | "compare";
type EeStatus = "checking" | "ready" | "not_configured" | "unavailable";

const NATURAL_COVER_LABEL = "tree cover, water, flooded vegetation or shrub & scrub";

function monthsApart(a: string, b: string): number {
  const d = Math.abs(new Date(a).getMonth() - new Date(b).getMonth());
  return Math.min(d, 12 - d);
}

function MapCenterOnNagpur() {
  const map = useMap();
  useEffect(() => { map.setView(NAGPUR_CENTER, 10); }, [map]);
  return null;
}

function MapSyncController({ selfRef, otherRef, isSyncing }: {
  selfRef: MutableRefObject<LeafletMap | null>;
  otherRef: MutableRefObject<LeafletMap | null>;
  isSyncing: MutableRefObject<boolean>;
}) {
  const map = useMap();
  useEffect(() => {
    selfRef.current = map;
    const onMove = () => {
      if (isSyncing.current || !otherRef.current) return;
      isSyncing.current = true;
      otherRef.current.setView(map.getCenter(), map.getZoom(), { animate: false });
      isSyncing.current = false;
    };
    map.on("move", onMove);
    return () => { map.off("move", onMove); };
  }, [map, selfRef, otherRef, isSyncing]);
  return null;
}

export function UrbanizationPage() {
  const [fromDate, setFromDate] = useState("2019-02-15");
  const [toDate, setToDate] = useState("2025-02-15");
  const [threshold, setThreshold] = useState(0.15);
  const [eeStatus, setEeStatus] = useState<EeStatus>("checking");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [mapView, setMapView] = useState<MapView>("gain");
  const [showGain, setShowGain] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const mapSectionRef = useRef<HTMLDivElement>(null);
  const baseMapRef = useRef<LeafletMap | null>(null);
  const recentMapRef = useRef<LeafletMap | null>(null);
  const isSyncingRef = useRef(false);

  useEffect(() => {
    fetch(`${API_BASE}/api/urbanization/status`)
      .then(r => r.json())
      .then(d => setEeStatus(!d.configured ? "not_configured" : d.ready ? "ready" : "unavailable"))
      .catch(() => setEeStatus("unavailable"));
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  function toggleFullscreen() {
    if (!document.fullscreenElement) mapSectionRef.current?.requestFullscreen();
    else document.exitFullscreen();
  }

  const seasonMismatch = monthsApart(fromDate, toDate) > 1;

  async function runAnalysis() {
    setError(null);
    const gapDays = (new Date(toDate).getTime() - new Date(fromDate).getTime()) / 86_400_000;
    if (fromDate < EARLIEST_DATE) { setError(`Pick a start date on or after ${EARLIEST_DATE}.`); return; }
    if (gapDays < MIN_GAP_DAYS) { setError("The dates must be at least 6 months apart."); return; }
    if (new Date(toDate).getTime() > Date.now()) { setError("The end date can't be in the future."); return; }

    setRunning(true);
    try {
      const params = new URLSearchParams({ fromDate, toDate, threshold: String(threshold) });
      const res = await fetch(`${API_BASE}/api/urbanization/tiles?${params}`);
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        if (body?.error === "not_configured") setEeStatus("not_configured");
        setError(body?.message ?? `The analysis failed (HTTP ${res.status}).`);
        return;
      }
      setResult(body as AnalysisResult);
      setMapView("gain");
    } catch {
      setError("Could not reach the SentraScope API.");
    } finally {
      setRunning(false);
    }
  }

  const share = result && result.stats.gainSqKm > 0
    ? (result.stats.gainOnNaturalCoverSqKm / result.stats.gainSqKm) * 100
    : null;

  return (
    <div className="min-h-screen relative text-[#f8fafc] bg-[#050000]">
      <div className="fixed inset-0 z-0 opacity-60 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,#7f1d1d_0%,#050000_75%)]" />
      <SiteNav active="/urbanization" accent="red" />

      <main className="max-w-[1080px] mx-auto mt-10 sm:mt-16 px-4 sm:px-6 relative z-10 pb-8">

        <section className="text-center mb-10 sm:mb-12">
          <div className="inline-flex items-center gap-2 bg-[#ef4444]/10 text-[#ef4444] px-4 py-1.5 rounded-full text-[0.72rem] font-bold uppercase tracking-[1px] border border-[#ef4444]/20 mb-5">
            <FlaskConical className="w-3.5 h-3.5" />
            Experimental · not yet validated
          </div>
          <h1 className="text-[clamp(2rem,6vw,3.6rem)] font-[850] tracking-[-2px] mb-4 bg-clip-text text-transparent bg-gradient-to-br from-white to-[#ef4444]">
            Urban growth in Nagpur district
          </h1>
          <p className="text-base sm:text-[1.1rem] text-[#94a3b8] max-w-[760px] mx-auto leading-relaxed">
            Pick two dates in the same season. Earth Engine builds a cloud-free Sentinel-2 composite for each, maps
            where the built-up index (NDBI) rose, and checks what that land was before using Google Dynamic World.
          </p>
        </section>

        {/* Earth Engine status */}
        {eeStatus === "checking" && (
          <Banner tone="neutral" icon={<RefreshCw className="w-4 h-4 animate-spin" />}>Checking the Earth Engine connection…</Banner>
        )}
        {eeStatus === "not_configured" && (
          <Banner tone="amber" icon={<KeyRound className="w-5 h-5" />} title="Earth Engine isn't connected on this server">
            The analysis can't run here, and SentraScope never shows simulated results instead. To run it yourself, set
            <code className="text-white mx-1">GEE_SERVICE_ACCOUNT_KEY</code> and <code className="text-white mx-1">GEE_PROJECT_ID</code>
            as described in the README.
          </Banner>
        )}
        {eeStatus === "unavailable" && (
          <Banner tone="amber" icon={<AlertTriangle className="w-5 h-5" />} title="Couldn't connect to Earth Engine">
            Credentials are set, but the connection failed. The server log has the details.
          </Banner>
        )}
        {eeStatus === "ready" && (
          <Banner tone="green" icon={<CheckCircle2 className="w-4 h-4" />}>Connected to Google Earth Engine.</Banner>
        )}

        {/* Analysis form + results */}
        <section className="mb-10 bg-[#1c0707]/60 border border-[#ef4444]/20 rounded-[28px] p-5 sm:p-8 backdrop-blur-xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 bg-[#ef4444]/10 rounded-xl flex items-center justify-center border border-[#ef4444]/20">
              <Search className="w-4 h-4 text-[#ef4444]" />
            </div>
            <div>
              <h2 className="text-white font-bold text-lg leading-tight">Run an analysis</h2>
              <p className="text-[#94a3b8] text-xs">Nagpur district, Maharashtra</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
            <DateField label="Earlier date" value={fromDate} min={EARLIEST_DATE} onChange={setFromDate} hint={`From ${EARLIEST_DATE}`} />
            <DateField label="Later date" value={toDate} min={EARLIEST_DATE} max={new Date().toISOString().slice(0, 10)} onChange={setToDate} hint="At least 6 months after the earlier date" />
            <div>
              <label htmlFor="threshold" className="block text-[#94a3b8] text-xs font-semibold uppercase tracking-wider mb-2">
                NDBI rise threshold: <span className="text-[#ef4444] font-mono">{threshold.toFixed(2)}</span>
              </label>
              <input id="threshold" type="range" min="0.05" max="0.50" step="0.05" value={threshold}
                onChange={e => setThreshold(parseFloat(e.target.value))}
                className="w-full accent-[#ef4444] cursor-pointer mt-1" />
              <div className="flex justify-between text-[#94a3b8]/60 text-[10px] mt-1">
                <span>0.05 (more gain)</span>
                <span>0.50 (stricter)</span>
              </div>
            </div>
          </div>

          {seasonMismatch && (
            <p className="mb-4 flex items-start gap-2 text-[#fbbf24] text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              These dates are in different seasons. Vegetation changes between seasons will show up as false growth;
              pick the same month in both years for a fairer comparison.
            </p>
          )}

          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={runAnalysis}
              disabled={running || eeStatus !== "ready"}
              className="flex items-center gap-2 bg-[#ef4444] text-white px-6 py-3 rounded-xl font-bold text-sm hover:-translate-y-0.5 transition-transform duration-200 disabled:opacity-50 disabled:translate-y-0 disabled:cursor-not-allowed"
            >
              {running
                ? <><RefreshCw className="w-4 h-4 animate-spin" /> Running on Earth Engine…</>
                : <><Zap className="w-4 h-4" /> Run analysis</>}
            </button>
            <span className="flex items-center gap-1.5 text-[#94a3b8] text-xs">
              <Info className="w-3.5 h-3.5" />
              A lower threshold flags more pixels as gain, including more false positives.
            </span>
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-4 py-2.5 text-sm">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}

          {result && (
            <div className="mt-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Stat color="#facc15" label="Built-up gain" value={`${result.stats.gainSqKm} km²`} note={`NDBI rise > ${result.stats.threshold}`} />
                <Stat color="#f97316" label="On former natural cover" value={`${result.stats.gainOnNaturalCoverSqKm} km²`} note="Per Dynamic World, before" />
                <Stat color="#fb7185" label="Share of gain" value={share === null ? "–" : `${share.toFixed(1)}%`} note="Natural cover ÷ all gain" />
                <Stat color="#94a3b8" label="Scenes used" value={`${result.method.scenes.baseline} / ${result.method.scenes.recent}`} note="Earlier / later composite" />
              </div>
              <p className="mt-4 text-xs text-[#94a3b8] leading-relaxed">
                {result.stats.fromDate} → {result.stats.toDate}. Not validated against ground truth yet, so treat these
                areas as experimental. "Natural cover" means Dynamic World labelled the land {NATURAL_COVER_LABEL} in the
                earlier window; it says nothing about ownership or legality.
              </p>
            </div>
          )}
        </section>

        {/* Map */}
        <section
          ref={mapSectionRef}
          className={`mb-10 bg-[#1c0707]/60 border border-[#ef4444]/20 backdrop-blur-xl ${isFullscreen ? "fixed inset-0 z-[9999] rounded-none flex flex-col" : "rounded-[28px] overflow-hidden"}`}
        >
          <div className="p-5 sm:p-6 pb-3 flex-shrink-0">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <div>
                <h3 className="text-white font-bold text-base flex items-center gap-2">
                  <MapIcon className="w-4 h-4 text-[#ef4444]" />
                  Map: Nagpur district
                </h3>
                <p className="text-[#94a3b8] text-xs mt-0.5">
                  {result ? `Sentinel-2 composites from Earth Engine · ${result.stats.fromDate} → ${result.stats.toDate}` : "Run an analysis to load the map layers"}
                </p>
              </div>
              {result && (
                <div className="flex flex-wrap gap-2 items-center">
                  <TabButton active={mapView === "gain"} onClick={() => setMapView("gain")} activeCls="bg-[#facc15] text-black">Built-up gain</TabButton>
                  <TabButton active={mapView === "baseline"} onClick={() => setMapView("baseline")} activeCls="bg-[#3b82f6] text-white">Earlier ({result.stats.fromDate.slice(0, 4)})</TabButton>
                  <TabButton active={mapView === "recent"} onClick={() => setMapView("recent")} activeCls="bg-[#3b82f6] text-white">Later ({result.stats.toDate.slice(0, 4)})</TabButton>
                  <TabButton active={mapView === "compare"} onClick={() => setMapView("compare")} activeCls="bg-[#8b5cf6] text-white">
                    <Columns2 className="w-3.5 h-3.5" /> Compare
                  </TabButton>
                  <button onClick={toggleFullscreen} title={isFullscreen ? "Exit fullscreen" : "Fullscreen map"}
                    className="p-2 rounded-xl bg-white/5 border border-white/10 text-[#94a3b8] hover:text-white hover:bg-white/10 transition-[color,background-color] duration-150">
                    {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  </button>
                </div>
              )}
            </div>

            {result && (mapView === "gain" || mapView === "compare") && (
              <div className="flex flex-wrap gap-4 text-xs mb-1">
                <LegendDot color="#facc15" label="Built-up gain" />
                <LegendDot color="#f97316" label={`Gain on former ${NATURAL_COVER_LABEL}`} />
              </div>
            )}
          </div>

          {!result && (
            <div className="h-[320px] flex items-center justify-center px-6 text-center border-t border-white/5">
              <p className="text-[#94a3b8] text-sm max-w-[420px]">
                Nothing is drawn until Earth Engine returns real results for the dates you choose.
              </p>
            </div>
          )}

          {result && mapView === "compare" && (
            <div className={`flex ${isFullscreen ? "flex-1 min-h-0" : "h-[420px] sm:h-[520px]"}`}>
              <div className="flex-1 relative overflow-hidden border-r border-white/20">
                <MapLabel tone="blue">Earlier · {result.stats.fromDate}</MapLabel>
                <MapContainer center={NAGPUR_CENTER} zoom={10} zoomControl={false} style={{ height: "100%", width: "100%", background: "#020a0a" }}>
                  <TileLayer url={BASEMAP_IMAGERY} attribution={BASEMAP_IMAGERY_ATTR} />
                  <MapCenterOnNagpur />
                  <MapSyncController selfRef={baseMapRef} otherRef={recentMapRef} isSyncing={isSyncingRef} />
                  <TileLayer key={`cmp-base-${result.tiles.baseline}`} url={result.tiles.baseline} attribution={S2_ATTR} />
                </MapContainer>
              </div>
              <div className="flex-1 relative overflow-hidden">
                <MapLabel tone="green">Later · {result.stats.toDate}</MapLabel>
                <MapContainer center={NAGPUR_CENTER} zoom={10} zoomControl={false} style={{ height: "100%", width: "100%", background: "#020a0a" }}>
                  <TileLayer url={BASEMAP_IMAGERY} attribution={BASEMAP_IMAGERY_ATTR} />
                  <MapCenterOnNagpur />
                  <MapSyncController selfRef={recentMapRef} otherRef={baseMapRef} isSyncing={isSyncingRef} />
                  <TileLayer key={`cmp-rec-${result.tiles.recent}`} url={result.tiles.recent} attribution={S2_ATTR} />
                  {showGain && <TileLayer key={`cmp-gain-${result.tiles.gain}`} url={result.tiles.gain} opacity={0.75} />}
                  {showGain && <TileLayer key={`cmp-nat-${result.tiles.gainOnNaturalCover}`} url={result.tiles.gainOnNaturalCover} opacity={0.9} />}
                </MapContainer>
                <button onClick={() => setShowGain(v => !v)}
                  className="absolute bottom-8 right-3 z-[900] px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide backdrop-blur-md border border-white/15 bg-black/60 text-[#facc15]">
                  {showGain ? "Hide gain overlay" : "Show gain overlay"}
                </button>
              </div>
            </div>
          )}

          {result && mapView !== "compare" && (
            <div className={`relative ${isFullscreen ? "flex-1 min-h-0" : "h-[420px] sm:h-[480px]"}`}>
              <MapContainer center={NAGPUR_CENTER} zoom={10} style={{ height: "100%", width: "100%", background: "#0a0202" }}>
                {mapView === "gain"
                  ? <TileLayer key="base-dark" url={BASEMAP_DARK} attribution={BASEMAP_DARK_ATTR} />
                  : <TileLayer key="base-imagery" url={BASEMAP_IMAGERY} attribution={BASEMAP_IMAGERY_ATTR} />}
                <MapCenterOnNagpur />
                {mapView === "gain" && <TileLayer key={`gain-${result.tiles.gain}`} url={result.tiles.gain} opacity={0.9} attribution={S2_ATTR} />}
                {mapView === "gain" && <TileLayer key={`nat-${result.tiles.gainOnNaturalCover}`} url={result.tiles.gainOnNaturalCover} opacity={0.95} />}
                {mapView === "baseline" && <TileLayer key={`base-${result.tiles.baseline}`} url={result.tiles.baseline} attribution={S2_ATTR} />}
                {mapView === "recent" && <TileLayer key={`rec-${result.tiles.recent}`} url={result.tiles.recent} attribution={S2_ATTR} />}
              </MapContainer>
            </div>
          )}
        </section>

        {/* Method */}
        <section className="mb-10 bg-[#1c0707]/60 border border-[#ef4444]/20 rounded-[28px] p-5 sm:p-8 backdrop-blur-xl">
          <h3 className="flex items-center gap-3 text-white text-xl font-bold mb-5">
            <Layers className="text-[#ef4444] w-5 h-5" />
            Method and parameters
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              ["Imagery", result?.method.satellite ?? "COPERNICUS/S2_SR_HARMONIZED"],
              ["Land cover (before)", result?.method.landCover ?? "GOOGLE/DYNAMICWORLD/V1, most common label"],
              ["Area", result?.method.area ?? "FAO/GAUL/2015/level2, ADM2_NAME = Nagpur"],
              ["Composite windows", result
                ? `${result.method.baselineWindow.start} to ${result.method.baselineWindow.end}; ${result.method.recentWindow.start} to ${result.method.recentWindow.end}`
                : "±45 days around each date"],
              ["Cloud filter", `Scenes under ${result?.method.maxCloudyPixelPercent ?? 20}% cloudy; SCL cloud, shadow, cirrus and snow masked`],
              ["Built-up gain", "NDBI(later) − NDBI(earlier) > threshold, and NDBI(later) > 0; 20 m focal min/max clean-up"],
              ["Area measured at", `${result?.method.areaScaleM ?? 20} m (native resolution of band B11)`],
              ["Validated", "No. A stratified accuracy assessment is planned."],
            ].map(([k, v]) => (
              <div key={k} className="bg-white/[0.02] border border-white/10 rounded-xl px-4 py-3">
                <div className="text-[#94a3b8] text-[10px] font-semibold uppercase tracking-wider">{k}</div>
                <div className="text-white text-xs font-mono mt-1 break-words">{v}</div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[#94a3b8] text-sm leading-relaxed">
            Known limits: dry bare soil and fallow fields can look like new construction; dates in different seasons
            produce false change; Dynamic World labels are model predictions with their own errors.
          </p>
        </section>
      </main>

      <SiteFooter accent="red" />
    </div>
  );
}

/* ─── Small components ────────────────────────────────────────── */

function Banner({ tone, icon, title, children }: { tone: "neutral" | "amber" | "green"; icon: React.ReactNode; title?: string; children: React.ReactNode }) {
  const styles = {
    neutral: "bg-white/5 border-white/10 text-[#cbd5e1]",
    amber: "bg-[#1a1200]/80 border-[#f59e0b]/30 text-[#f59e0b]",
    green: "bg-[#001a00]/80 border-[#22c55e]/30 text-[#22c55e]",
  }[tone];
  return (
    <div className={`mb-6 border rounded-2xl p-4 flex items-start gap-3 backdrop-blur-xl ${styles}`}>
      <span className="shrink-0 mt-0.5">{icon}</span>
      <div className="text-sm">
        {title && <p className="font-bold mb-1">{title}</p>}
        <p className={title ? "text-[#94a3b8] text-xs leading-relaxed" : "text-xs font-semibold"}>{children}</p>
      </div>
    </div>
  );
}

function DateField({ label, value, min, max, onChange, hint }: { label: string; value: string; min?: string; max?: string; onChange: (v: string) => void; hint: string }) {
  const id = label.toLowerCase().replace(/\s+/g, "-");
  return (
    <div>
      <label htmlFor={id} className="block text-[#94a3b8] text-xs font-semibold uppercase tracking-wider mb-2">{label}</label>
      <input id={id} type="date" value={value} min={min} max={max} onChange={e => onChange(e.target.value)}
        className="w-full bg-[#0a0202] border border-[#ef4444]/20 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-[#ef4444]/60 transition-colors [color-scheme:dark]" />
      <p className="text-[#94a3b8]/60 text-[10px] mt-1">{hint}</p>
    </div>
  );
}

function Stat({ color, label, value, note }: { color: string; label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl p-4 border" style={{ background: `${color}0d`, borderColor: `${color}4d` }}>
      <div className="text-[#94a3b8] text-[11px] font-semibold uppercase tracking-wider mb-2">{label}</div>
      <div className="font-[800] text-2xl font-mono" style={{ color }}>{value}</div>
      <div className="text-[#94a3b8] text-xs mt-1">{note}</div>
    </div>
  );
}

function TabButton({ active, onClick, activeCls, children }: { active: boolean; onClick: () => void; activeCls: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-[color,background-color] duration-150 flex items-center gap-1.5 ${active ? activeCls : "bg-white/5 text-[#94a3b8] hover:text-white border border-white/10"}`}>
      {children}
    </button>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="w-3 h-3 rounded-sm" style={{ background: color }} />
      <span className="text-[#94a3b8]">{label}</span>
    </div>
  );
}

function MapLabel({ tone, children }: { tone: "blue" | "green"; children: React.ReactNode }) {
  const cls = tone === "blue" ? "bg-[#3b82f6]/20 border-[#3b82f6]/30 text-[#93c5fd]" : "bg-[#22c55e]/20 border-[#22c55e]/30 text-[#86efac]";
  return (
    <div className={`absolute top-0 left-0 right-0 z-[800] flex items-center justify-center py-1.5 backdrop-blur-sm border-b ${cls}`}>
      <span className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5"><Satellite className="w-3 h-3" />{children}</span>
    </div>
  );
}
