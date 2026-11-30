import { ShieldCheck, Globe, Database, Satellite, MessageSquare, ExternalLink } from "lucide-react";
import { SiteNav, SiteFooter, REPO_URL } from "@/components/SiteChrome";

const THIRD_PARTIES = [
  { name: "Google Fonts", why: "loads the Inter and JetBrains Mono fonts" },
  { name: "CARTO", why: "serves the dark base map tiles" },
  { name: "Esri World Imagery", why: "serves the satellite base map on the urban growth page" },
  { name: "Open-Meteo", why: "returns the UV index for the map centre" },
  { name: "Google Earth Engine", why: "serves the urban growth map tiles after you run an analysis" },
];

const SOURCES = [
  { name: "WAQI (World Air Quality Index)", url: "https://aqicn.org/", terms: "Free API for non-commercial use. Readings originally come from CPCB and other agencies, which are credited next to each reading." },
  { name: "NASA FIRMS", url: "https://firms.modaps.eosdis.nasa.gov/", terms: "Open NASA data. Fire detections are from NASA's Fire Information for Resource Management System (LANCE), part of NASA ESDIS." },
  { name: "Open-Meteo", url: "https://open-meteo.com/", terms: "Free for non-commercial use; data under CC BY 4.0." },
  { name: "Copernicus Sentinel-2", url: "https://dataspace.copernicus.eu/", terms: "Free and open. Urban growth maps contain modified Copernicus Sentinel data." },
  { name: "Google Dynamic World", url: "https://dynamicworld.app/", terms: "CC BY 4.0. Produced by Google in partnership with the National Geographic Society and the World Resources Institute." },
  { name: "OpenStreetMap & CARTO", url: "https://www.openstreetmap.org/copyright", terms: "Base map © OpenStreetMap contributors, © CARTO." },
];

function Section({ icon: Icon, title, children }: { icon: typeof Globe; title: string; children: React.ReactNode }) {
  return (
    <section className="mb-12 last:mb-0">
      <h2 className="text-[1.5rem] font-[800] text-white mb-4 flex items-center gap-3">
        <Icon className="w-6 h-6 text-[#38bdf8]" />
        {title}
      </h2>
      <div className="text-[#94a3b8] leading-[1.8] text-[1.02rem] space-y-4">{children}</div>
    </section>
  );
}

export function PrivacyPage() {
  return (
    <>
      <div className="bg-glow" />
      <SiteNav active="/privacy" />

      <div className="max-w-[900px] mx-auto pt-20 sm:pt-24 pb-10 px-4 sm:px-6 text-center">
        <p className="uppercase tracking-[3px] text-[#38bdf8] font-bold text-sm mb-4">Privacy &amp; data</p>
        <h1 className="font-[850] tracking-[-1.5px] leading-[1.1] mb-6 text-[clamp(2.2rem,5vw,3.4rem)] bg-clip-text text-transparent bg-gradient-to-br from-white to-[#38bdf8]">
          What this site collects, and where its data comes from
        </h1>
        <p className="text-[#94a3b8] text-[1.1rem] leading-relaxed max-w-[640px] mx-auto">
          Short version: no accounts, no tracking, and every dataset is credited below.
        </p>
      </div>

      <div className="max-w-[900px] mx-auto mb-16 px-4 sm:px-6">
        <div className="bg-[#0f172a]/60 backdrop-blur-xl border border-white/10 rounded-[28px] p-7 sm:p-12">
          <Section icon={ShieldCheck} title="What SentraScope collects">
            <p>
              There are no accounts, no sign-up and no analytics or advertising scripts. SentraScope sets no cookies.
            </p>
            <p>
              The server logs each request's method, path, status code and time, to debug problems. It does not log
              your IP address. The hosting provider may keep its own access logs under its own policy.
            </p>
          </Section>

          <Section icon={Globe} title="Other services your browser talks to">
            <p>Some parts of the page load directly from these services, which see your IP address like any website would:</p>
            <ul className="list-disc pl-6 space-y-1">
              {THIRD_PARTIES.map(t => (
                <li key={t.name}><span className="text-white">{t.name}</span>: {t.why}</li>
              ))}
            </ul>
          </Section>

          <Section icon={Satellite} title="What the satellite analysis can and can't show">
            <p>
              The urban growth maps use 10–20 m satellite pixels. They can't identify people or individual households.
            </p>
            <p>
              Land cover is not land ownership or legal status. When the map shows built-up gain on land that used to be
              tree cover or water, that is a land-cover change, not evidence that anything was illegal.
            </p>
            <p>
              The analysis hasn't been checked against ground truth yet, so treat its numbers as experimental.
            </p>
          </Section>

          <Section icon={Database} title="Data sources and credits">
            <ul className="space-y-4">
              {SOURCES.map(s => (
                <li key={s.name}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-white font-semibold hover:underline inline-flex items-center gap-1">
                    {s.name} <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <p className="text-[0.95rem]">{s.terms}</p>
                </li>
              ))}
            </ul>
          </Section>

          <Section icon={MessageSquare} title="Questions or corrections">
            <p>
              If a number looks wrong, or you think a source is credited incorrectly,{" "}
              <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer" className="text-[#38bdf8] hover:underline">open an issue on GitHub</a>.
            </p>
          </Section>
        </div>
      </div>

      <SiteFooter />
    </>
  );
}
