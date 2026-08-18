"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, ChevronDown, LayoutGrid } from "lucide-react";
import { GROUP_LABELS, TOOLS } from "@/lib/tools";
import { TOOL_ICONS, GROUP_ICONS, GROUP_ACCENTS } from "@/lib/toolIcons";

const GROUPS = ["convert", "organize", "secure", "ai"] as const;

interface Props {
  /** current tool id (optional — highlights the active tool in the menu) */
  activeToolId?: string;
}

export default function ToolsDropdown({ activeToolId }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm transition ${
          open
            ? "bg-white/10 text-white"
            : "text-slate-400 hover:bg-white/5 hover:text-white"
        }`}
      >
        Tools
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <>
          {/* click shield — portaled to <body>: the header's backdrop-filter would otherwise
              trap a `fixed` overlay inside the 64px header instead of covering the page */}
          {createPortal(
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />,
            document.body,
          )}
          <div className="absolute left-1/2 top-full z-50 -translate-x-1/2 pt-3">
            {/* gradient panel — dark base with brand glows, fully opaque so tools stay readable */}
            <div className="animate-fade-up relative w-[min(96vw,1100px)] overflow-hidden rounded-2xl border border-white/10 bg-[#0b1120] shadow-2xl shadow-black/60">
            {/* background glows */}
            <div className="pointer-events-none absolute inset-0" aria-hidden>
              <div className="absolute -top-24 -left-20 h-56 w-56 rounded-full bg-indigo-500/20 blur-[80px]" />
              <div className="absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-cyan-400/15 blur-[80px]" />
              <div className="absolute top-1/3 right-1/4 h-32 w-32 rounded-full bg-violet-500/15 blur-[60px]" />
            </div>
            {/* panel header */}
            <div className="relative flex items-center justify-between border-b border-white/5 px-5 py-3.5">
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-slate-400">
                <LayoutGrid className="h-3.5 w-3.5 text-indigo-300" />
                All tools
              </p>
              <Link
                href="/#tools"
                onClick={() => setOpen(false)}
                className="flex items-center gap-1 text-[11px] font-medium text-indigo-300 transition hover:text-indigo-200"
              >
                View all
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {/* grouped tools — iLovePDF style: every group is a horizontal band, title above, tools flowing left to right across the full width */}
            <div className="relative space-y-4 p-4">
              {GROUPS.map((g) => {
                const GroupIcon = GROUP_ICONS[g];
                const accent = GROUP_ACCENTS[g];
                return (
                  <div key={g}>
                    <p className={`flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-widest ${accent.text}`}>
                      <GroupIcon className="h-3 w-3" />
                      {GROUP_LABELS[g]}
                    </p>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {TOOLS.filter((t) => t.group === g).map((t) => {
                        const Icon = TOOL_ICONS[t.icon];
                        const active = t.id === activeToolId;
                        return (
                          <li key={t.id}>
                            <Link
                              href={`/tools/${t.id}`}
                              onClick={() => setOpen(false)}
                              className={`group/tool flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                active
                                  ? "border-indigo-400/40 bg-gradient-to-r from-indigo-500/25 to-cyan-400/10 text-white"
                                  : "border-white/5 bg-white/[0.03] text-slate-300 hover:border-indigo-400/40 hover:bg-indigo-500/10 hover:text-white"
                              }`}
                            >
                              <Icon className={`h-3.5 w-3.5 shrink-0 ${accent.text} transition-transform group-hover/tool:scale-110`} />
                              <span className="whitespace-nowrap">{t.name}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>

            {/* footer */}
            <div className="relative border-t border-white/5 bg-[#0d1424] px-5 py-3">
              <p className="text-[11px] text-slate-500">
                <span className="font-semibold text-slate-300">46 tools</span> · Merge, split, compress, convert,
                secure &amp; AI — all in one place.
              </p>
            </div>
          </div>
          </div>
        </>
      )}
    </div>
  );
}
