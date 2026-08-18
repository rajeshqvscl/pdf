"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, ListOrdered, HelpCircle, Sparkles } from "lucide-react";
import { TOOLS, GROUP_LABELS, toolById } from "@/lib/tools";
import { TOOL_CONTENT } from "@/lib/toolContent";
import type { ToolId } from "@/lib/types";

export default function ToolInfoSection({ toolId }: { toolId: ToolId }) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const tool = toolById(toolId);
  const content = TOOL_CONTENT[toolId];

  // related tools = same group, excluding the current one (up to 6)
  const related = TOOLS.filter((t) => t.group === tool.group && t.id !== toolId).slice(0, 6);

  if (!content) return null;

  return (
    <div className="mt-8 space-y-6">
      {/* long description */}
      <p className="text-[13px] leading-relaxed text-slate-400">{content.longDescription}</p>

      {/* how to use */}
      <section className="rounded-2xl border border-white/8 bg-white/[0.02] p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
            <ListOrdered className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-semibold text-white">How to use {tool.name}</h2>
        </div>
        <ol className="space-y-3">
          {content.steps.map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-400 text-[10px] font-bold text-white">
                {i + 1}
              </span>
              <span className="text-[13px] leading-relaxed text-slate-300">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* FAQ */}
      <section className="rounded-2xl border border-white/8 bg-white/[0.02] p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300">
            <HelpCircle className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-semibold text-white">Frequently asked questions</h2>
        </div>
        <div className="space-y-2.5">
          {content.faq.map((f, i) => (
            <div key={i} className={`overflow-hidden rounded-xl border transition ${openFaq === i ? "border-indigo-400/30 bg-indigo-500/5" : "border-white/5"}`}>
              <button
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13px] font-medium text-slate-200 transition hover:text-white"
              >
                {f.q}
                <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200 ${openFaq === i ? "rotate-180" : ""}`} />
              </button>
              {openFaq === i && (
                <p className="px-4 pb-3.5 text-[12px] leading-relaxed text-slate-400">{f.a}</p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* related tools */}
      {related.length > 0 && (
        <section className="rounded-2xl border border-white/8 bg-white/[0.02] p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">More {GROUP_LABELS[tool.group]} tools</h2>
              <p className="text-[11px] text-slate-500">Try these next — they work great together</p>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {related.map((t) => (
              <Link
                key={t.id}
                href={`/tools/${t.id}`}
                className="group flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] px-3.5 py-2.5 text-[13px] text-slate-300 transition hover:border-indigo-400/40 hover:bg-indigo-500/5 hover:text-white"
              >
                {t.name}
                <ArrowRight className="h-3.5 w-3.5 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-300" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
