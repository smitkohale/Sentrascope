import { useState } from "react";
import { Link } from "wouter";
import { Menu, X } from "lucide-react";

export const REPO_URL = "https://github.com/smitkohale/Sentrascope";

type Accent = "sky" | "red";

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/urbanization", label: "Urban growth" },
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy & data" },
] as const;

// Full class strings per accent so Tailwind can see them at build time.
const STYLES: Record<Accent, {
  nav: string; logo: string; active: string; hover: string; drawer: string; footer: string; footerLink: string;
}> = {
  sky: {
    nav: "bg-[#020617]/70 border-white/10",
    logo: "drop-shadow-[0_0_8px_rgba(56,189,248,0.4)]",
    active: "text-[#f8fafc] border-[#38bdf8] drop-shadow-[0_0_8px_rgba(56,189,248,0.5)]",
    hover: "hover:border-[#38bdf8]",
    drawer: "bg-[#020617]/95",
    footer: "border-white/10 bg-[#020617]/40",
    footerLink: "hover:text-[#38bdf8]",
  },
  red: {
    nav: "bg-[#050000]/80 border-[#ef4444]/20",
    logo: "drop-shadow-[0_0_8px_rgba(239,68,68,0.4)]",
    active: "text-[#f8fafc] border-[#ef4444] drop-shadow-[0_0_8px_rgba(239,68,68,0.5)]",
    hover: "hover:border-[#ef4444]",
    drawer: "bg-[#050000]/95",
    footer: "border-[#ef4444]/10 bg-[#050000]/60",
    footerLink: "hover:text-[#ef4444]",
  },
};

export function SiteNav({ active, accent = "sky" }: { active: string; accent?: Accent }) {
  const [open, setOpen] = useState(false);
  const s = STYLES[accent];

  return (
    <>
      <nav className={`flex justify-between items-center px-4 sm:px-6 py-4 sm:py-5 backdrop-blur-md sticky top-0 z-50 border-b ${s.nav}`}>
        <Link href="/" className="flex items-center gap-3 font-extrabold text-[1.2rem] sm:text-[1.4rem] text-[#f8fafc] tracking-tight">
          <img src="/logo.svg" alt="" className={`w-7 sm:w-8 h-7 sm:h-8 rounded-full object-cover ${s.logo}`} />
          <span>SentraScope</span>
        </Link>

        <div className="hidden md:flex gap-7 lg:gap-9 items-center">
          {NAV_LINKS.map(l => (
            <Link
              key={l.href}
              href={l.href}
              className={`text-sm font-medium pb-1 border-b-2 transition-colors ${active === l.href ? s.active : `text-[#94a3b8] hover:text-[#f8fafc] border-transparent ${s.hover}`}`}
            >
              {l.label}
            </Link>
          ))}
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-[#94a3b8] hover:text-[#f8fafc] text-sm font-medium transition-colors pb-1 border-b-2 border-transparent">
            GitHub
          </a>
        </div>

        <button
          onClick={() => setOpen(o => !o)}
          className="md:hidden p-2 text-[#f8fafc] transition-colors"
          aria-label="Toggle menu"
          aria-expanded={open}
        >
          {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </nav>

      {open && (
        <div className={`md:hidden fixed inset-0 top-[61px] z-40 backdrop-blur-md flex flex-col px-6 pt-8 gap-6 animate-in fade-in slide-in-from-top-2 duration-200 ${s.drawer}`}>
          {NAV_LINKS.map(l => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className={`text-lg font-semibold border-b border-white/10 pb-4 transition-colors ${active === l.href ? "text-[#f8fafc]" : "text-[#94a3b8] hover:text-[#f8fafc]"}`}
            >
              {l.label}
            </Link>
          ))}
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-lg font-semibold border-b border-white/10 pb-4 text-[#94a3b8] hover:text-[#f8fafc] transition-colors">
            GitHub
          </a>
        </div>
      )}
    </>
  );
}

export function SiteFooter({ accent = "sky" }: { accent?: Accent }) {
  const s = STYLES[accent];
  const link = `text-[#94a3b8] text-sm transition-colors ${s.footerLink}`;

  return (
    <footer className={`relative z-10 mt-8 sm:mt-16 pt-12 sm:pt-16 pb-8 px-4 sm:px-6 border-t ${s.footer}`}>
      <div className="max-w-[1200px] mx-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8 sm:gap-10 md:gap-16 mb-10 sm:mb-16">
        <div className="sm:col-span-2">
          <div className="flex items-center gap-3 font-extrabold text-xl text-[#f8fafc] tracking-tight mb-4 sm:mb-6">
            <img src="/logo.svg" alt="" className="w-8 h-8 rounded-full object-cover" />
            <span>SentraScope</span>
          </div>
          <p className="text-[#94a3b8] max-w-[420px] text-[0.95rem] leading-relaxed">
            An open-source environmental data project focused on Nagpur, India. Every number on this site is either
            fetched from a named public source or computed from satellite imagery by code you can read.
          </p>
        </div>
        <div>
          <h4 className="text-white mb-4 sm:mb-6 font-semibold text-sm">Explore</h4>
          <div className="flex flex-col gap-3">
            <Link href="/dashboard" className={link}>Dashboard</Link>
            <Link href="/urbanization" className={link}>Urban growth</Link>
            <Link href="/about" className={link}>About</Link>
          </div>
        </div>
        <div>
          <h4 className="text-white mb-4 sm:mb-6 font-semibold text-sm">Project</h4>
          <div className="flex flex-col gap-3">
            <Link href="/privacy" className={link}>Privacy &amp; data sources</Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className={link}>Source code</a>
            <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer" className={link}>MIT License</a>
          </div>
        </div>
      </div>
      <div className="max-w-[1200px] mx-auto pt-8 border-t border-white/10 flex flex-col sm:flex-row justify-between gap-2 text-xs text-[#94a3b8]">
        <p>&copy; 2026 SentraScope · MIT License</p>
        <p>Made in Nagpur, India</p>
      </div>
    </footer>
  );
}
