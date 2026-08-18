"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  GraduationCap,
  IndianRupee,
  Minus,
  ShieldCheck,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";

const PLANS = [
  {
    name: "Free",
    tagline: "Best for simple use",
    icon: Zap,
    price: "₹0",
    period: "forever",
    note: null as string | null,
    features: [
      "Access to essential tools",
      "5 tasks per day",
      "20 MB files per task",
      "Client-side merge, split & compress",
      "Community support",
    ],
    cta: "Start for free",
    highlight: false,
  },
  {
    name: "Premium",
    tagline: "Best for advanced use",
    icon: Sparkles,
    price: "₹249",
    period: "/month",
    note: "₹2,990 billed annually — save 17%",
    features: [
      "Unlimited document processing",
      "500 MB files per task",
      "All 46 tools + full AI suite",
      "OCR & PDF ⇄ Word / Excel / PPT",
      "Batch processing",
      "Digital signatures",
      "Ad-free with priority support",
      "2,000 AI credits / month",
    ],
    cta: "Go Premium",
    highlight: true,
  },
  {
    name: "Enterprise",
    tagline: "Best for growing teams",
    icon: Building2,
    price: "Custom",
    period: "",
    note: "Scalable, customized pricing for your business.",
    features: [
      "Everything in Premium",
      "API access & automation",
      "Team workspaces + SSO",
      "White-label & on-premise deploy",
      "Dedicated account manager",
      "Audit logs & SLA",
    ],
    cta: "Contact sales",
    highlight: false,
  },
];

type Cell = boolean | string;

const COMPARE: { section: string; rows: { label: string; vals: [Cell, Cell, Cell] }[] }[] = [
  {
    section: "Tools",
    rows: [
      { label: "Merge PDF", vals: [true, true, true] },
      { label: "Split PDF", vals: [true, true, true] },
      { label: "Compress PDF", vals: [true, true, true] },
      { label: "PDF ⇄ Word / Excel / PPT", vals: [false, true, true] },
      { label: "OCR (scanned PDFs)", vals: [false, true, true] },
      { label: "AI Summary & Chat with citations", vals: [false, true, true] },
      { label: "Structured extraction to Excel / JSON", vals: [false, true, true] },
      { label: "Digital signatures", vals: [false, true, true] },
      { label: "Batch processing", vals: ["Limited", "Unlimited", "Unlimited"] },
    ],
  },
  {
    section: "Limits",
    rows: [
      { label: "Tasks per day", vals: ["5", "Unlimited", "Unlimited"] },
      { label: "File size per task", vals: ["20 MB", "500 MB", "Custom"] },
      { label: "AI credits", vals: ["—", "2,000 / mo", "Custom"] },
    ],
  },
  {
    section: "Experience",
    rows: [
      { label: "Web, Desktop & Mobile", vals: [true, true, true] },
      { label: "Ad-free experience", vals: [false, true, true] },
      { label: "Priority support", vals: [false, true, true] },
    ],
  },
  {
    section: "Business",
    rows: [
      { label: "Dedicated account manager", vals: [false, false, true] },
      { label: "Single Sign-On (SSO)", vals: [false, false, true] },
      { label: "API access", vals: [false, false, true] },
      { label: "White-label & on-premise", vals: [false, false, true] },
      { label: "Audit logs & SLA", vals: [false, false, true] },
    ],
  },
  {
    section: "Security",
    rows: [
      { label: "AES-256 encryption", vals: [true, true, true] },
      { label: "Client-side processing", vals: [true, true, true] },
      { label: "GDPR-ready, no data retention", vals: [true, true, true] },
    ],
  },
];

const FAQS = [
  {
    q: "What do I get with the Free plan?",
    a: "The Free plan gives you access to our essential tools — merge, split, compress, rotate and watermark — processed entirely in your browser. You can run up to 5 tasks a day with files up to 20 MB, perfect for light use.",
  },
  {
    q: "Why should I upgrade to Premium?",
    a: "Premium unlocks unlimited document processing, larger files, the full AI suite (summary, chat with citations, OCR, structured extraction), batch processing, digital signatures and priority support. It's the complete AI Document Studio experience.",
  },
  {
    q: "Can I switch plans if my needs change?",
    a: "Absolutely. You're always in control — upgrade, downgrade or cancel anytime from your account settings. Changes apply immediately, and yearly plans are prorated.",
  },
  {
    q: "What payment methods do you accept?",
    a: "We accept all major credit and debit cards, UPI, net banking and PayPal. Enterprise plans can also pay via bank transfer and get invoiced.",
  },
  {
    q: "Can I invoice my team or company?",
    a: "Yes, we issue a tax invoice on all paid plans. For Enterprise, we support centralized billing — put every teammate on one invoice and add or remove seats as you scale.",
  },
  {
    q: "Is my data safe with AI Document Studio?",
    a: "Completely. Basic tools run entirely in your browser — files never touch a server. AI features are processed over AES-256 encrypted connections, never retained, and fully GDPR-compliant.",
  },
];

function CellIcon({ value }: { value: Cell }) {
  if (typeof value === "boolean") {
    return value ? (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-400/10">
        <Check className="h-4 w-4 text-emerald-400" />
      </span>
    ) : (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.03]">
        <Minus className="h-4 w-4 text-slate-600" />
      </span>
    );
  }
  return <span className="text-xs font-medium text-slate-300">{value}</span>;
}

export default function PricingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <main className="bg-mesh min-h-screen">
      <Navbar />

      {/* Hero */}
      <section className="px-4 pb-12 pt-36 text-center">
        <div className="mx-auto max-w-3xl">
          <div className="glass animate-fade-up mx-auto mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-cyan-200">
            <IndianRupee className="h-3.5 w-3.5" />
            Pricing plans
          </div>
          <h1 className="animate-fade-up text-4xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-5xl md:text-6xl" style={{ animationDelay: "80ms" }}>
            Choose the plan that <span className="grad-text">suits you</span>
          </h1>
          <p className="animate-fade-up mx-auto mt-5 max-w-xl text-base leading-relaxed text-slate-400 sm:text-lg" style={{ animationDelay: "160ms" }}>
            Start free and upgrade when you scale. Every paid plan is ad-free,
            watermark-free and backed by priority support.
          </p>
        </div>
      </section>

      {/* Plan cards */}
      <section className="mx-auto max-w-6xl px-4 pb-16">
        <div className="grid gap-5 md:grid-cols-3">
          {PLANS.map((p) => {
            return (
              <div
                key={p.name}
                className={`glass card-hover relative flex flex-col rounded-3xl p-7 ${
                  p.highlight ? "border-indigo-400/50 bg-gradient-to-b from-indigo-500/15 to-transparent" : ""
                }`}
              >
                {p.highlight && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 px-3.5 py-1 text-[11px] font-semibold text-white shadow-lg shadow-indigo-500/30">
                    Most popular
                  </span>
                )}
                <div className="flex items-center gap-2">
                  <p.icon className={`h-5 w-5 ${p.highlight ? "text-indigo-300" : "text-slate-300"}`} />
                  <h3 className="text-sm font-semibold text-white">{p.name}</h3>
                  <span className="ml-auto text-[11px] text-slate-500">{p.tagline}</span>
                </div>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="text-5xl font-extrabold tracking-tight text-white">{p.price}</span>
                  <span className="text-sm text-slate-500">{p.period}</span>
                </div>
                <p className="mt-1.5 min-h-[18px] text-[11px] text-slate-500">{p.note}</p>

                <ul className="mt-5 flex-1 space-y-2.5 text-[13px] text-slate-400">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      {f}
                    </li>
                  ))}
                </ul>

                {p.name === "Enterprise" ? (
                  <div className="mt-7 flex flex-col gap-2">
                    <a
                      href="mailto:sales@aidocumentstudio.app?subject=Enterprise%20plan"
                      className="w-full rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 py-3 text-center text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:scale-[1.02]"
                    >
                      Contact sales
                    </a>
                    <a
                      href="mailto:sales@aidocumentstudio.app?subject=Enterprise%20plan"
                      className="w-full rounded-xl border border-white/10 py-3 text-center text-sm font-semibold text-slate-300 transition hover:border-indigo-400/50"
                    >
                      Let&apos;s talk
                    </a>
                  </div>
                ) : (
                  <Link
                    href="/tools/merge"
                    className={`mt-7 block w-full rounded-xl py-3 text-center text-sm font-semibold transition ${
                      p.highlight
                        ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/25 hover:scale-[1.02]"
                        : "glass text-slate-200 hover:border-indigo-400/50"
                    }`}
                  >
                    {p.cta}
                  </Link>
                )}
              </div>
            );
          })}
        </div>

        {/* Student offer */}
        <div className="glass mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border-indigo-400/25 bg-indigo-500/5 p-6 sm:flex-row">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/25 to-cyan-400/20">
              <GraduationCap className="h-5 w-5 text-indigo-300" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Students & educators go free</p>
              <p className="text-[13px] text-slate-400">
                Are you a student or academic professional? Get a full year of Premium — free.
              </p>
            </div>
          </div>
          <Link
            href="/verify-education"
            className="shrink-0 rounded-xl border border-indigo-400/40 px-5 py-2.5 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/10"
          >
            Verify education status
          </Link>
        </div>
      </section>

      {/* Comparison table */}
      <section id="compare" className="mx-auto max-w-6xl px-4 py-16">
        <div className="mb-10 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-400">Compare the plans</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Every tool, every limit — <span className="grad-text">side by side</span>
          </h2>
        </div>

        <div className="glass overflow-x-auto rounded-3xl">
          <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-500">
                <th className="px-6 py-4 font-semibold">Features</th>
                <th className="px-6 py-4 font-semibold">Free</th>
                <th className="bg-indigo-500/10 px-6 py-4 font-semibold text-indigo-300">Premium</th>
                <th className="px-6 py-4 font-semibold">Enterprise</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((group) => (
                <Fragment key={group.section}>
                  <tr className="border-b border-white/5 bg-white/[0.02]">
                    <td colSpan={4} className="px-6 py-3 text-xs font-semibold uppercase tracking-wider text-cyan-300/80">
                      {group.section}
                    </td>
                  </tr>
                  {group.rows.map((row) => (
                    <tr key={row.label} className="border-b border-white/5 last:border-0">
                      <td className="px-6 py-3.5 text-slate-300">{row.label}</td>
                      {row.vals.map((v, i) => (
                        <td key={i} className={`px-6 py-3.5 ${i === 1 ? "bg-indigo-500/10" : ""}`}>
                          <CellIcon value={v} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Social proof stats */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="glass rounded-3xl p-8 sm:p-12">
          <p className="text-center text-sm text-slate-400">Join the professionals trusting AI Document Studio</p>
          <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { value: "#1", label: "most-used client-side document studio" },
              { value: "4.9", label: "average rating from 12,000+ users" },
              { value: "1M+", label: "documents processed every month" },
              { value: "82%", label: "cost savings for teams who switch" },
            ].map((s) => (
              <div key={s.label} className="text-center">
                <p className="grad-text text-4xl font-extrabold tracking-tight">{s.value}</p>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">{s.label}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star key={i} className="h-4 w-4 fill-amber-400 text-amber-400" />
            ))}
            <span className="ml-2 text-xs text-slate-500">Loved by students, freelancers and Fortune 500 teams alike.</span>
          </div>
        </div>
      </section>

      {/* Security */}
      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="grid items-center gap-10 md:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">Your documents are in good hands</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white">
              Enjoy every tool. <span className="grad-text">Keep your data safe.</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              Core tools run entirely in your browser — files never touch a server. AI processing
              is encrypted end-to-end, retained for seconds and never used for training.
            </p>
            <ul className="mt-6 space-y-3 text-[13px] text-slate-300">
              {[
                "AES-256 encryption on all uploads",
                "Client-side processing via WebAssembly",
                "GDPR-compliant, zero data retention",
                "ISO 27001-grade infrastructure",
              ].map((b) => (
                <li key={b} className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                  {b}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative">
            <div className="glass absolute inset-0 -z-10 rounded-3xl bg-gradient-to-br from-indigo-500/10 to-cyan-400/10 blur-2xl" />
            <div className="glass rounded-3xl p-6 font-mono text-[12px] leading-7 text-slate-300">
              <p className="text-slate-500">// your browser, not our servers</p>
              <p><span className="text-cyan-300">merge</span>(files) <span className="text-slate-500">// WASM</span></p>
              <p><span className="text-cyan-300">ocr</span>(scan.pdf) <span className="text-violet-300">// premium</span></p>
              <p><span className="text-cyan-300">ai.chat</span>(pdf, question) <span className="text-slate-500">// citations</span></p>
              <p className="mt-3 text-slate-500">// everything encrypted, nothing stored</p>
              <p><span className="text-emerald-300">aes256</span>(file) <span className="text-slate-500">// in transit</span></p>
              <p><span className="text-emerald-300">retention</span>(seconds) <span className="text-slate-500">// not days</span></p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-3xl px-4 py-16">
        <div className="mb-10 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-400">Frequently asked questions</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white">Questions? Answered.</h2>
        </div>
        <div className="space-y-3">
          {FAQS.map((f, i) => (
            <div key={f.q} className={`glass overflow-hidden rounded-2xl transition ${openFaq === i ? "border-indigo-400/40" : ""}`}>
              <button
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left text-sm font-semibold text-white transition hover:text-indigo-200"
              >
                {f.q}
                <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${openFaq === i ? "rotate-180" : ""}`} />
              </button>
              {openFaq === i && (
                <p className="px-6 pb-5 text-[13px] leading-relaxed text-slate-400">{f.a}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-20 pt-8">
        <div className="glass relative overflow-hidden rounded-3xl p-10 text-center sm:p-14">
          <div className="absolute inset-0 -z-10 bg-gradient-to-br from-indigo-500/15 to-cyan-400/10" />
          <h2 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Empower your business with <span className="grad-text">AI Document Studio</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-slate-400">
            Streamline document workflows, speed up approvals and work smarter as a team.
            Talk to sales for a custom Enterprise plan.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href="mailto:sales@aidocumentstudio.app?subject=Enterprise%20plan"
              className="group inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-7 py-3.5 text-sm font-semibold text-white shadow-xl shadow-indigo-500/30 transition hover:scale-[1.03]"
            >
              Contact sales
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </a>
            <Link
              href="/tools/merge"
              className="glass inline-flex items-center gap-2 rounded-xl px-7 py-3.5 text-sm font-semibold text-slate-200 transition hover:border-indigo-400/50"
            >
              Start free — no card required
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
