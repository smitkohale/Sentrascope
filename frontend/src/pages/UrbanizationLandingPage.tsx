import { Link } from "wouter";
import { ArrowRight, Satellite, Map as MapIcon, Layers, TreePine, Ruler, FlaskConical, Activity } from "lucide-react";
import { SiteNav, SiteFooter } from "@/components/SiteChrome";

const FACTS = [
  ["Area", "Nagpur district (FAO GAUL 2015 boundary)"],
  ["Imagery", "Sentinel-2, 10 m visible/NIR, 20 m SWIR"],
  ["Composites", "Median of cloud-masked scenes, ±45 days around each date"],
  ["Validation", "Not yet; an accuracy assessment is planned"],
];

const STEPS = [
  { icon: Satellite, title: "Build two composites", desc: "For each date, take every Sentinel-2 surface-reflectance scene within ±45 days that is under 20% cloud, mask cloud, shadow and snow pixels, and keep the median." },
  { icon: Layers, title: "Compute NDBI", desc: "The Normalized Difference Built-up Index compares short-wave infrared (B11) with near-infrared (B8). Built-up surfaces usually score higher than vegetation." },
  { icon: MapIcon, title: "Map built-up gain", desc: "Pixels where NDBI rose by more than your threshold, and that read as built-up in the recent image, count as gain. A 20 m clean-up pass removes isolated pixels." },
  { icon: TreePine, title: "Check what the land was before", desc: "Google Dynamic World's most common label in the earlier window shows whether the land was tree cover, water, flooded vegetation or scrub before it changed." },
  { icon: Ruler, title: "Measure area", desc: "Gain is summed in square kilometres at 20 m resolution, the native resolution of the SWIR band." },
];

const LIMITS = [
  "Dry, bare soil and fallow fields can have high NDBI and look like new construction, especially in summer.",
  "If the two dates fall in different seasons, changes in vegetation show up as false growth. Pick dates in the same month.",
  "Dynamic World labels are themselves model predictions with their own errors.",
  "Land cover says nothing about who owns the land or whether building on it was allowed.",
];

export function UrbanizationLandingPage() {
  return (
    <>
      <div className="fixed inset-0 z-0 pointer-events-none bg-[radial-gradient(circle_at_50%_0%,#7f1d1d_0%,#050000_70%)] opacity-70" />
      <SiteNav active="/urbanization" accent="red" />

      <main className="relative z-10">
        <section className="pt-20 sm:pt-32 pb-12 sm:pb-16 px-4 sm:px-6 text-center max-w-[1100px] mx-auto">
          <div className="inline-flex items-center gap-2 bg-[#ef4444]/10 text-[#ef4444] px-4 py-1.5 rounded-full text-xs font-semibold mb-6 sm:mb-8 border border-[#ef4444]/20">
            <FlaskConical className="w-3.5 h-3.5" />
            Experimental · not yet validated
          </div>
          <h1 className="text-[clamp(2rem,7vw,4.5rem)] leading-[1.05] mb-6 sm:mb-8 font-[850] tracking-[-2px] bg-clip-text text-transparent bg-gradient-to-br from-white via-white to-[#ef4444]">
            Where is Nagpur growing?<br />
            <span className="text-[#ef4444]">Measured from Sentinel-2, not guessed.</span>
          </h1>
          <p className="text-[#94a3b8] text-base sm:text-xl mb-8 sm:mb-12 max-w-[780px] mx-auto leading-relaxed">
            Pick two dates. SentraScope compares cloud-free Sentinel-2 composites of Nagpur district on Google Earth
            Engine, maps where the built-up index rose, and reports how much of that land was tree cover, water or
            scrub before.
          </p>

          <div className="flex gap-3 sm:gap-4 justify-center flex-wrap">
            <Link href="/urbanization/dashboard" className="inline-flex items-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 bg-[#ef4444] text-white rounded-xl font-bold text-sm sm:text-[0.95rem] shadow-[0_10px_30px_-10px_rgba(239,68,68,0.5)] hover:-translate-y-1 transition-transform duration-200">
              Run the analysis
              <ArrowRight className="w-[16px] sm:w-[18px] h-[16px] sm:h-[18px]" />
            </Link>
            <a href="#method" className="inline-flex items-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 bg-transparent text-white border border-white/10 rounded-xl font-bold text-sm sm:text-[0.95rem] hover:bg-white/5 hover:border-[#94a3b8] transition-[border-color,background-color] duration-200">
              How it works
            </a>
            <Link href="/dashboard" className="inline-flex items-center gap-2.5 px-6 sm:px-8 py-3.5 sm:py-4 bg-[#38bdf8]/10 text-white border border-[#38bdf8]/30 rounded-xl font-bold text-sm sm:text-[0.95rem] hover:bg-[#38bdf8]/20 hover:border-[#38bdf8] transition-[border-color,background-color] duration-200">
              <Activity className="w-[16px] sm:w-[18px] h-[16px] sm:h-[18px] text-[#38bdf8]" />
              Dashboard
            </Link>
          </div>
        </section>

        <div className="bg-[#0f0505]/60 border-y border-[#ef4444]/10 py-5 mt-6 px-4">
          <dl className="max-w-[1100px] mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            {FACTS.map(([k, v]) => (
              <div key={k}>
                <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">{k}</dt>
                <dd className="text-[#cbd5e1]">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <section id="method" className="py-12 sm:py-16 px-4 sm:px-6 max-w-[1200px] mx-auto scroll-mt-24">
          <div className="text-center mb-10 sm:mb-12">
            <h2 className="text-[clamp(1.5rem,4vw,2.5rem)] font-[800] tracking-tight text-white mb-3">How the analysis works</h2>
            <p className="text-[#94a3b8] max-w-[620px] mx-auto text-base">
              Five steps, all run on Google Earth Engine. The code is in <code className="text-[#fca5a5]">backend/src/routes/urbanization.ts</code>.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {STEPS.map((f, i) => (
              <div key={f.title} className="bg-[#1c0707]/50 border border-[#ef4444]/15 rounded-2xl p-5 sm:p-6">
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-[#ef4444]/40 font-[900] text-2xl font-mono">{String(i + 1).padStart(2, "0")}</span>
                  <div className="text-[#ef4444] bg-[#ef4444]/10 w-10 h-10 flex items-center justify-center rounded-xl">
                    <f.icon className="w-5 h-5" />
                  </div>
                </div>
                <h3 className="text-white font-bold text-base mb-2">{f.title}</h3>
                <p className="text-[#94a3b8] text-sm leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="pb-12 sm:pb-16 px-4 sm:px-6 max-w-[900px] mx-auto">
          <div className="bg-[#1c0707]/70 border border-[#ef4444]/25 rounded-3xl p-7 sm:p-10">
            <h2 className="text-white font-bold text-xl mb-4">Known limits</h2>
            <ul className="list-disc pl-5 space-y-2 text-[#94a3b8] leading-relaxed">
              {LIMITS.map(l => <li key={l}>{l}</li>)}
            </ul>
            <div className="mt-8">
              <Link href="/urbanization/dashboard" className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-[#ef4444] text-white rounded-xl font-bold text-[0.95rem] hover:-translate-y-0.5 transition-transform duration-200">
                Run the analysis
                <ArrowRight className="w-[18px] h-[18px]" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter accent="red" />
    </>
  );
}
