import { Link } from "wouter";
import { ArrowRight, Building2, Wind, Flame, Sun, CircleCheck, ExternalLink } from "lucide-react";
import { SiteNav, SiteFooter, REPO_URL } from "@/components/SiteChrome";

const SOURCES = [
  "WAQI (aqicn.org)",
  "NASA FIRMS",
  "Open-Meteo",
  "Copernicus Sentinel-2",
  "Google Dynamic World",
  "OpenStreetMap / CARTO",
];

const FEATURES = [
  {
    icon: Wind,
    title: "Air quality",
    body: "AQI from the monitoring station nearest to wherever the map is centred, with the station's name, how far away it is and when it took the reading.",
    source: "WAQI · US EPA scale",
  },
  {
    icon: Flame,
    title: "Active fires",
    body: "Satellite fire detections across India from the last 7 days. Every dot is a real detection; hover it for the time and fire intensity.",
    source: "NASA FIRMS",
  },
  {
    icon: Sun,
    title: "UV index",
    body: "Current and peak UV index for the map centre. This comes from a weather model, not a ground sensor, and the page says so.",
    source: "Open-Meteo",
  },
  {
    icon: Building2,
    title: "Urban growth in Nagpur",
    body: "Where Nagpur district's built-up index rose between two dates you pick, and how much of that land was tree cover, water or scrub before.",
    source: "Sentinel-2 · Dynamic World · Earth Engine",
  },
];

const NEXT = [
  "A daily pipeline that stores history (Python, DuckDB, dbt) instead of only showing live readings.",
  "An analysis of whether regional crop and forest fires drive Nagpur's worst air days.",
  "A Nagpur urban-growth map for 2018–2025 with published accuracy figures.",
];

export function LandingPage() {
  return (
    <>
      <div className="bg-glow" />
      <SiteNav active="/" />

      <main>
        <section className="pt-20 sm:pt-32 pb-12 sm:pb-16 px-4 sm:px-6 text-center max-w-[1100px] mx-auto">
          <div className="inline-flex items-center gap-2 bg-[#38bdf8]/10 text-[#38bdf8] px-4 py-1.5 rounded-full text-xs font-semibold mb-6 sm:mb-8 border border-[#38bdf8]/20">
            <CircleCheck className="w-3.5 h-3.5" />
            Open source · work in progress
          </div>
          <h1 className="text-[clamp(2rem,7vw,4.5rem)] leading-[1.05] mb-6 sm:mb-8 font-[850] tracking-[-2px] bg-clip-text text-transparent bg-gradient-to-br from-white via-white to-[#38bdf8]">
            Environmental data for India,<br />
            <span className="text-[#38bdf8]">with the source on every number.</span>
          </h1>
          <p className="text-[#94a3b8] text-base sm:text-xl mb-8 sm:mb-12 max-w-[760px] mx-auto leading-relaxed">
            SentraScope maps live air quality, fire and UV data, and measures Nagpur's urban growth from satellite
            imagery. When a source is down, the page says "No data" instead of filling the gap with an estimate.
          </p>

          <div className="flex gap-3 sm:gap-4 justify-center flex-wrap">
            <Link href="/dashboard" className="inline-flex items-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 bg-[#38bdf8] text-black rounded-xl font-bold text-sm sm:text-[0.95rem] shadow-[0_10px_30px_-10px_rgba(56,189,248,0.5)] hover:-translate-y-1 transition-transform duration-200">
              Open the dashboard
              <ArrowRight className="w-[16px] sm:w-[18px] h-[16px] sm:h-[18px]" />
            </Link>
            <Link href="/urbanization" className="inline-flex items-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 bg-[#ef4444]/10 text-white border border-[#ef4444]/30 rounded-xl font-bold text-sm sm:text-[0.95rem] hover:bg-[#ef4444]/25 hover:border-[#ef4444] hover:-translate-y-1 transition-[transform,border-color,background-color] duration-200">
              <Building2 className="w-[16px] sm:w-[18px] h-[16px] sm:h-[18px] text-[#ef4444]" />
              Urban growth in Nagpur
            </Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 bg-transparent text-white border border-white/10 rounded-xl font-bold text-sm sm:text-[0.95rem] hover:bg-white/5 hover:border-[#94a3b8] transition-[border-color,background-color] duration-200">
              View the code
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </section>

        <div className="bg-[#0f172a]/40 border-y border-white/10 py-4 mt-10 sm:mt-16 px-4">
          <div className="max-w-[1100px] mx-auto flex flex-wrap justify-center items-center gap-x-6 gap-y-2 font-mono text-xs sm:text-sm text-[#94a3b8]">
            <span className="text-slate-500 uppercase tracking-wider">Data from</span>
            {SOURCES.map(s => <span key={s}>{s}</span>)}
          </div>
        </div>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 py-12 sm:py-16 px-4 sm:px-6 max-w-[1100px] mx-auto">
          {FEATURES.map(({ icon: Icon, title, body, source }) => (
            <div key={title} className="bg-[#0f172a]/60 backdrop-blur-md border border-white/10 p-6 sm:p-8 rounded-3xl flex flex-col">
              <div className="text-[#38bdf8] bg-[#38bdf8]/10 w-11 h-11 flex items-center justify-center rounded-xl mb-5"><Icon /></div>
              <h2 className="text-xl font-bold text-white mb-2">{title}</h2>
              <p className="text-[#94a3b8] text-[0.95rem] leading-relaxed flex-grow">{body}</p>
              <p className="mt-4 font-mono text-[11px] uppercase tracking-wider text-slate-500">Source: {source}</p>
            </div>
          ))}
        </section>

        <section className="px-4 sm:px-6 max-w-[1100px] mx-auto pb-8">
          <div className="bg-[#0f172a]/40 border border-white/10 rounded-3xl p-6 sm:p-8">
            <h2 className="text-white font-bold text-lg mb-4">What's next</h2>
            <ul className="space-y-2 text-[#94a3b8] text-[0.95rem] leading-relaxed list-disc pl-5">
              {NEXT.map(item => <li key={item}>{item}</li>)}
            </ul>
            <a href={`${REPO_URL}#roadmap`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 mt-5 text-sm text-[#38bdf8] hover:underline">
              Full roadmap on GitHub <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
