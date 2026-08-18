import Link from "next/link";
import {
  ArrowRight,
  Braces,
  MessageSquareText,
  ScanText,
  Sparkles,
  Wand2,
  type LucideIcon,
} from "lucide-react";

interface AiTool {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  featured?: boolean;
}

const AI_TOOLS: AiTool[] = [
  {
    id: "ai-chat",
    name: "Chat with PDF",
    description:
      "Ask questions in plain language — get answers with page citations straight from your document.",
    icon: MessageSquareText,
    featured: true,
  },
  {
    id: "ocr",
    name: "OCR",
    description: "Turn scanned PDFs into searchable, selectable text.",
    icon: ScanText,
  },
  {
    id: "ai-detect",
    name: "AI Detect",
    description: "Instantly identify the document type and get suggested next actions.",
    icon: Wand2,
  },
  {
    id: "ai-summarize",
    name: "AI Summary",
    description: "Get a clean, structured summary of any document in seconds.",
    icon: Sparkles,
  },
  {
    id: "ai-extract",
    name: "Structured Extract",
    description: "Pull fields from invoices, resumes and contracts into clean data.",
    icon: Braces,
  },
];

export default function AiSection() {
  const featured = AI_TOOLS.find((t) => t.featured)!;
  const rest = AI_TOOLS.filter((t) => !t.featured);

  return (
    <section id="ai" className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
      <div className="mb-10 text-center">
        <div className="glass mx-auto mb-5 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-fuchsia-200">
          <Sparkles className="h-3.5 w-3.5" />
          PDF Intelligence
        </div>
        <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          AI that <span className="grad-text">understands</span> your documents
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-slate-400">
          Beyond conversion — summarize, chat with citations, OCR scans and extract
          structured data. All with answers you can trace back to the page.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* featured — Chat with PDF */}
        <Link
          href={`/tools/${featured.id}`}
          className="glass card-hover group relative flex flex-col justify-between overflow-hidden rounded-2xl p-6 hover:border-fuchsia-400/40 lg:col-span-2"
        >
          <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-fuchsia-500/15 blur-[70px]" aria-hidden />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500/25 to-violet-500/15 text-fuchsia-300 transition-transform group-hover:scale-110">
              <featured.icon className="h-6 w-6" />
            </div>
            <span className="rounded-full border border-fuchsia-400/25 bg-fuchsia-400/10 px-3 py-1 text-[11px] font-medium text-fuchsia-200">
              Most loved
            </span>
          </div>
          <div className="relative mt-6">
            <h3 className="text-lg font-bold text-white">{featured.name}</h3>
            <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-slate-400">
              {featured.description}
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-fuchsia-300 opacity-0 transition-opacity group-hover:opacity-100">
              Open tool
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </span>
          </div>
          {/* fake chat bubble */}
          <div className="relative mt-6 hidden gap-2 sm:flex">
            <div className="ml-auto w-fit max-w-[75%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2.5 text-xs text-white">
              Summarize this contract in 3 bullets
            </div>
          </div>
          <div className="relative mt-2 flex gap-2">
            <div className="w-fit max-w-[85%] rounded-2xl rounded-tl-sm border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs leading-relaxed text-slate-300">
              • 12-month term with auto-renewal
              <br />• ₹50K monthly retainer
              <br />• 30-day notice to exit
            </div>
          </div>
        </Link>

        {/* rest — 2x2 grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-1 lg:grid-cols-1 xl:grid-cols-2">
          {rest.map((t) => (
            <Link
              key={t.id}
              href={`/tools/${t.id}`}
              className="glass card-hover group flex flex-col rounded-2xl p-5 hover:border-fuchsia-400/40"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500/25 to-violet-500/15 text-fuchsia-300 transition-transform group-hover:scale-110">
                <t.icon className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-semibold text-white">{t.name}</h3>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-400">{t.description}</p>
              <span className="mt-3 text-[11px] font-medium text-fuchsia-300 opacity-0 transition-opacity group-hover:opacity-100">
                Open tool →
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="glass mt-6 flex flex-col items-center justify-between gap-4 rounded-2xl border-fuchsia-400/25 bg-fuchsia-500/5 p-6 sm:flex-row">
        <div className="flex items-center gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500/25 to-violet-500/15">
            <Sparkles className="h-5 w-5 text-fuchsia-300" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Try the AI suite free</p>
            <p className="text-[13px] text-slate-400">
              No sign-up to start — 5 AI tasks a day on the Free plan.
            </p>
          </div>
        </div>
        <Link
          href="/tools/ai-chat"
          className="group inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-violet-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-fuchsia-500/25 transition hover:scale-[1.02]"
        >
          Start chatting with your PDF
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </section>
  );
}
