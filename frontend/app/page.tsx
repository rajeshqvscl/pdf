import Link from "next/link";
import {
  ArrowRight,
  Cpu,
  Sparkles,
  ShieldCheck,
  IndianRupee,
  Building2,
  Lock,
  Zap,
  AlertTriangle,
} from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import ToolsGrid from "@/components/landing/ToolsGrid";
import AiSection from "@/components/landing/AiSection";

const VALUE_PROPS = [
  {
    icon: Cpu,
    title: "In your browser",
    desc: "Merge, split, compress and more run locally — your files never leave your device.",
    color: "text-cyan-300",
    tile: "from-cyan-500/25 to-blue-500/15",
  },
  {
    icon: Zap,
    title: "Instant & free",
    desc: "No installs, no sign-up, no watermarks. 46 tools ready with just a few clicks.",
    color: "text-indigo-300",
    tile: "from-indigo-500/25 to-violet-500/15",
  },
  {
    icon: Sparkles,
    title: "AI that understands",
    desc: "Summarize, chat with citations, OCR and extract structured data from any document.",
    color: "text-fuchsia-300",
    tile: "from-fuchsia-500/25 to-violet-500/15",
  },
];

const PLANS = [
  {
    name: "Free",
    price: "₹0",
    period: "forever",
    note: null as string | null,
    features: ["5 tasks / day", "20 MB files", "Client-side tools", "Community support"],
    cta: "Start free",
    highlight: false,
  },
  {
    name: "Premium",
    price: "₹249 / $3",
    period: "/month",
    note: null as string | null,
    features: ["Unlimited tasks", "500 MB files", "All AI tools", "OCR", "Batch processing", "Priority queue"],
    cta: "Go Premium",
    highlight: true,
  },
  {
    name: "Enterprise",
    price: "Custom",
    period: "",
    note: null as string | null,
    features: ["API access", "Team workspaces", "White label", "On-premise deploy", "Audit logs", "SLA"],
    cta: "Talk to us",
    highlight: false,
  },
];

export default function Landing() {
  return (
    <main className="bg-mesh min-h-screen">
      <Navbar />

      {/* Hero — simple, iLovePDF style */}
      <section className="relative overflow-hidden px-4 pb-10 pt-36 sm:pt-40">
        <div className="mx-auto max-w-3xl text-center">
          <div className="glass animate-fade-up mx-auto mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-cyan-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            Privacy-first · Files never leave your browser
          </div>
          <h1 className="animate-fade-up text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-6xl" style={{ animationDelay: "80ms" }}>
            Every PDF tool you need,
            <br />
            <span className="grad-text">in one place.</span>
          </h1>
          <p className="animate-fade-up mx-auto mt-6 max-w-xl text-base leading-relaxed text-slate-400 sm:text-lg" style={{ animationDelay: "160ms" }}>
            Merge, split, compress, convert and secure PDFs with just a few clicks.
            Simple, fast and completely free to start.
          </p>
          <div className="animate-fade-up mt-9 flex flex-wrap items-center justify-center gap-3" style={{ animationDelay: "240ms" }}>
            <Link
              href="/tools/merge"
              className="group inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-7 py-3.5 text-sm font-semibold text-white shadow-xl shadow-indigo-500/30 transition hover:scale-[1.03]"
            >
              Choose a tool — it&apos;s free
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <a
              href="#tools"
              className="glass inline-flex items-center gap-2 rounded-xl px-7 py-3.5 text-sm font-semibold text-slate-200 transition hover:border-indigo-400/50"
            >
              Browse all tools
            </a>
          </div>
        </div>
      </section>

      {/* AI Disclaimer Banner */}
      <div className="mx-auto max-w-3xl px-4 pb-6">
        <div className="rounded-2xl border border-amber-400/20 bg-amber-500/5 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-400" />
            <p className="text-[13px] leading-relaxed text-slate-400">
              <strong className="text-amber-300">Disclaimer:</strong> AI-powered features may produce
              inaccurate or incomplete results. Always verify AI-generated content independently.
              See our <Link href="/disclaimer" className="text-indigo-400 underline underline-offset-2 hover:text-indigo-300">full disclaimer</Link> for details.
            </p>
          </div>
        </div>
      </div>

      {/* Tools grid — the main attraction, iLovePDF style */}
      <div id="tools">
        <ToolsGrid />
      </div>

      {/* AI tools — the navbar "AI" link scrolls here */}
      <AiSection />

      {/* Value props — simple 3-card row */}
      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-4 md:grid-cols-3">
          {VALUE_PROPS.map((v) => (
            <div key={v.title} className="glass card-hover rounded-2xl p-6">
              <div className={`mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${v.tile} ${v.color}`}>
                <v.icon className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-semibold text-white">{v.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">{v.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing — simple */}
      <section id="pricing" className="mx-auto max-w-6xl px-4 py-16">
        <div className="mb-12 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-400">Simple pricing</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">Start free. Upgrade when you scale.</h2>
          <Link href="/pricing" className="group mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-300 transition hover:text-indigo-200">
            Compare all plans in detail
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {PLANS.map((p) => (
            <div
              key={p.name}
              className={`glass card-hover relative rounded-3xl p-7 ${
                p.highlight ? "border-indigo-400/50 bg-gradient-to-b from-indigo-500/15 to-transparent" : ""
              }`}
            >
              {p.highlight && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 px-3.5 py-1 text-[11px] font-semibold text-white">
                  Most popular
                </span>
              )}
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">{p.name}</h3>
              </div>
              <div className="mt-4 flex items-baseline gap-1">
                <span className="text-4xl font-extrabold text-white">{p.price}</span>
                <span className="text-xs text-slate-500">{p.period}</span>
              </div>
              <p className="mt-1 min-h-[16px] text-[11px] text-slate-500">{p.note}</p>
              <ul className="mt-4 space-y-2.5 text-[13px] text-slate-400">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <span className="mt-0.5 text-emerald-400">✓</span> {f}
                  </li>
                ))}
              </ul>
              <Link
                href={p.name === "Enterprise" ? "/pricing" : "/tools/merge"}
                className={`mt-7 block w-full rounded-xl py-3 text-center text-sm font-semibold transition ${
                  p.highlight
                    ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/25 hover:scale-[1.02]"
                    : "glass text-slate-200 hover:border-indigo-400/50"
                }`}
              >
                {p.cta}
              </Link>
            </div>
          ))}
        </div>

        {/* trust strip */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-slate-500">
          {["AES-256 encryption", "No data retention", "GDPR-friendly", "WebAssembly powered"].map((b) => (
            <span key={b} className="flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-emerald-400" /> {b}
            </span>
          ))}
        </div>
      </section>

      {/* AI Disclaimer Banner — bottom */}
      <div className="mx-auto max-w-3xl px-4 pb-6">
        <div className="rounded-2xl border border-amber-400/20 bg-amber-500/5 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-400" />
            <p className="text-[13px] leading-relaxed text-slate-400">
              <strong className="text-amber-300">Disclaimer:</strong> AI-powered features may produce
              inaccurate or incomplete results. Always verify AI-generated content independently.
              See our <Link href="/disclaimer" className="text-indigo-400 underline underline-offset-2 hover:text-indigo-300">full disclaimer</Link> for details.
            </p>
          </div>
        </div>
      </div>

      <Footer />
    </main>
  );
}
