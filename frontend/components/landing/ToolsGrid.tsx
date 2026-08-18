"use client";

import { useState } from "react";
import Link from "next/link";
import { Cpu, Globe } from "lucide-react";
import { TOOLS, GROUP_LABELS } from "@/lib/tools";
import { TOOL_ICONS, GROUP_ACCENTS } from "@/lib/toolIcons";

const TABS = [
  { id: "all", label: "All" },
  { id: "organize", label: "Organize PDF" },
  { id: "convert", label: "Convert PDF" },
  { id: "secure", label: "PDF Security" },
  { id: "ai", label: "PDF Intelligence" },
] as const;

export default function ToolsGrid() {
  const [tab, setTab] = useState<string>("all");

  const visible = tab === "all" ? TOOLS : TOOLS.filter((t) => t.group === tab);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:py-20">
      <div className="mb-10 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-400">
          Every tool you need
        </p>
        <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          46 tools, one place. <span className="grad-text">100% free to start.</span>
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-slate-400">
          Merge, split, compress, convert and secure PDFs in just a few clicks —
          most tools run entirely in your browser.
        </p>
      </div>

      {/* filter tabs */}
      <div className="mb-8 flex flex-wrap items-center justify-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-2 text-[13px] font-medium transition ${
              tab === t.id
                ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/25"
                : "glass text-slate-400 hover:border-indigo-400/40 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* tool cards — horizontal: icon left, text right */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((tool) => {
          const Icon = TOOL_ICONS[tool.icon];
          const accent = GROUP_ACCENTS[tool.group];
          return (
            <Link
              key={tool.id}
              href={`/tools/${tool.id}`}
              className={`glass card-hover group relative flex items-center gap-4 rounded-2xl p-4 ${accent.border}`}
            >
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${accent.tile} ${accent.text} transition-transform group-hover:scale-110`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-semibold text-white">{tool.name}</h3>
                  {tool.clientSide ? (
                    <span className="flex shrink-0 items-center gap-1 text-[10px] text-cyan-400/70">
                      <Cpu className="h-3 w-3" /> browser
                    </span>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 text-[10px] text-slate-600">
                      <Globe className="h-3 w-3" /> server
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-slate-400">
                  {tool.description}
                </p>
                <span className={`mt-1.5 inline-block text-[11px] font-medium ${accent.text} opacity-0 transition-opacity group-hover:opacity-100`}>
                  Open tool →
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
