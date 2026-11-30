import { Link } from "wouter";
import { Info, Wind, Flame, Sun, Building2, ArrowUpRight, ExternalLink } from "lucide-react";
import { SiteNav, SiteFooter, REPO_URL } from "@/components/SiteChrome";

const LAYERS = [
  {
    icon: Wind,
    title: "Air quality",
    href: "/dashboard",
    source: "WAQI API, which republishes readings from CPCB and other agencies",
    updates: "Hourly at most stations; cached on the server for 10 minutes",
    limits: "The nearest station can be tens of kilometres away. WAQI uses the US EPA AQI scale, which has different breakpoints from India's official NAQI.",
  },
  {
    icon: Flame,
    title: "Active fires",
    href: "/dashboard",
    source: "NASA FIRMS near-real-time feed (VIIRS on Suomi NPP, falling back to NOAA-20 or MODIS)",
    updates: "A few hours after each satellite pass; cached for 30 minutes",
    limits: "Misses small fires and fires under cloud or thick smoke. Gas flares and industrial heat show up too. State views use a rough bounding box, not the state border.",
  },
  {
    icon: Sun,
    title: "UV index",
    href: "/dashboard",
    source: "Open-Meteo forecast API",
    updates: "Hourly model output",
    limits: "A model estimate for the map centre, not a measurement from a sensor.",
  },
  {
    icon: Building2,
    title: "Urban growth (Nagpur)",
    href: "/urbanization",
    source: "Sentinel-2 surface reflectance and Google Dynamic World, processed on Google Earth Engine",
    updates: "Computed on demand for the dates you pick",
    limits: "Not yet checked against ground truth. Dry bare soil can look like new buildings, and dates in different seasons produce false change.",
  },
];

export function AboutPage() {
  return (
    <>
      <div className="bg-glow" />
      <SiteNav active="/about" />

      <main className="max-w-[1000px] mx-auto pt-20 sm:pt-24 pb-8 px-4 sm:px-6">
        <div className="text-center mb-14">
          <div className="inline-flex items-center gap-2 bg-[#38bdf8]/10 text-[#38bdf8] px-4 py-1.5 rounded-full text-xs font-semibold mb-8 border border-[#38bdf8]/20">
            <Info className="w-3.5 h-3.5" />
            About
          </div>
          <h1 className="text-[clamp(2.2rem,5vw,3.6rem)] font-[850] mb-6 tracking-[-2px] bg-clip-text text-transparent bg-gradient-to-br from-white via-white to-[#38bdf8]">
            What SentraScope is, and isn't
          </h1>
          <p className="text-[#94a3b8] text-lg max-w-[760px] mx-auto leading-relaxed">
            SentraScope is an open-source project by{" "}
            <a href="https://github.com/smitkohale" target="_blank" rel="noreferrer" className="text-white underline decoration-white/30 hover:decoration-white">Smit Kohale</a>,
            a computer science graduate from Nagpur. It is being rebuilt around one rule: show real data with its
            source, or show nothing.
          </p>
        </div>

        <h2 className="text-white font-bold text-2xl mb-6">What works today</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-16">
          {LAYERS.map(({ icon: Icon, title, href, source, updates, limits }) => (
            <div key={title} className="bg-[#0f172a]/60 backdrop-blur-md p-7 rounded-3xl border border-white/10 relative">
              <Link href={href} className="absolute top-6 right-6 w-8 h-8 flex items-center justify-center rounded-lg bg-white/5 text-[#94a3b8] border border-white/10 hover:text-white transition-colors" title={`Open ${title}`}>
                <ArrowUpRight className="w-4 h-4" />
              </Link>
              <div className="text-[#38bdf8] bg-[#38bdf8]/10 w-11 h-11 flex items-center justify-center rounded-xl mb-5 border border-[#38bdf8]/20"><Icon /></div>
              <h3 className="text-xl text-white font-bold mb-4">{title}</h3>
              <dl className="space-y-3 text-[0.92rem] leading-relaxed">
                <div><dt className="text-slate-500 text-xs uppercase tracking-wider">Source</dt><dd className="text-[#cbd5e1]">{source}</dd></div>
                <div><dt className="text-slate-500 text-xs uppercase tracking-wider">Updates</dt><dd className="text-[#cbd5e1]">{updates}</dd></div>
                <div><dt className="text-slate-500 text-xs uppercase tracking-wider">Limits</dt><dd className="text-[#cbd5e1]">{limits}</dd></div>
              </dl>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className="bg-[#0f172a]/40 border border-white/10 rounded-3xl p-7">
            <h2 className="text-white font-bold text-lg mb-4">Roadmap</h2>
            <ol className="space-y-3 text-[#94a3b8] text-[0.95rem] leading-relaxed list-decimal pl-5">
              <li>A Python pipeline that collects fire, air-quality and weather data every day and keeps the history.</li>
              <li>An analysis of how much regional fires add to Nagpur's PM2.5, controlling for weather and season.</li>
              <li>A yearly urban-growth map for Nagpur (2018–2025) with a published accuracy assessment.</li>
            </ol>
          </section>
          <section className="bg-[#0f172a]/40 border border-white/10 rounded-3xl p-7">
            <h2 className="text-white font-bold text-lg mb-4">How it's built</h2>
            <ul className="space-y-3 text-[#94a3b8] text-[0.95rem] leading-relaxed list-disc pl-5">
              <li>React, Vite, Tailwind CSS and Leaflet for the site.</li>
              <li>A small Express (TypeScript) API that proxies the data sources and runs the Earth Engine analysis.</li>
              <li>An OpenAPI spec with generated Zod schemas to validate what goes in and out of the API.</li>
            </ul>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 mt-5 text-sm text-[#38bdf8] hover:underline">
              Source code on GitHub (MIT) <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </section>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
