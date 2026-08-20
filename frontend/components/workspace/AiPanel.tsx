"use client";

import { useEffect, useState } from "react";
import {
  Wand2,
  Sparkles,
  Braces,
  MessageSquareText,
  Loader2,
  Send,
  FileSearch,
  ExternalLink,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ChatResult, DetectionResult, ExtractResult } from "@/lib/types";
import Markdown from "./Markdown";

type Tab = "detect" | "summary" | "extract" | "chat";

interface Props {
  file: File | null;
  /** Switch the panel to this tab whenever it changes (e.g. a sidebar AI tool click). */
  initialTab?: Tab;
}

export default function AiPanel({ file, initialTab }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab ?? "detect");

  // follow sidebar AI tool selection
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detection, setDetection] = useState<DetectionResult | null>(null);
  const [summary, setSummary] = useState<{ summary: string; mode: string } | null>(null);
  const [extraction, setExtraction] = useState<ExtractResult | null>(null);
  const [chat, setChat] = useState<ChatResult | null>(null);
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<{ q: string; a: string }[]>([]);

  // reset all results whenever the active file changes
  useEffect(() => {
    setDetection(null);
    setSummary(null);
    setExtraction(null);
    setChat(null);
    setHistory([]);
    setQuestion("");
    setError(null);
  }, [file]);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: Tab; label: string; icon: typeof Wand2 }[] = [
    { id: "detect", label: "Detect", icon: Wand2 },
    { id: "summary", label: "Summary", icon: Sparkles },
    { id: "extract", label: "Extract", icon: Braces },
    { id: "chat", label: "Chat", icon: MessageSquareText },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-white/5 px-3 py-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              tab === t.id
                ? "bg-gradient-to-r from-indigo-500/25 to-cyan-400/15 text-cyan-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-3 overflow-auto p-4">
        {!file && (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <FileSearch className="h-8 w-8 text-slate-600" />
            <p className="max-w-[220px] text-xs text-slate-500">
              Upload a PDF to unlock AI detect, summary, extraction and chat
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {file && tab === "detect" && (
          <>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => setDetection(await api.ai.detect(file)))
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              Detect document type
            </button>
            {detection && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                    {detection.type.replace(/_/g, " ")}
                  </span>
                  <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                    {(detection.confidence * 100).toFixed(0)}% sure
                  </span>
                </div>
                {detection.evidence.length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    Found: {detection.evidence.slice(0, 6).join(", ")}
                  </p>
                )}
                <div className="pt-1">
                  <p className="mb-1.5 text-[11px] font-medium text-slate-400">Suggested actions</p>
                  <div className="flex flex-wrap gap-1.5">
                    {detection.suggested_actions.map((a) => (
                      <span key={a} className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-2.5 py-1 text-[11px] text-cyan-200">
                        {a}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {file && tab === "summary" && (
          <>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => setSummary(await api.ai.summarize(file)))
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generate summary
            </button>
            {summary && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">Summary</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      summary.mode === "llm"
                        ? "bg-emerald-400/10 text-emerald-300"
                        : "bg-amber-400/10 text-amber-300"
                    }`}
                  >
                    {summary.mode === "llm" ? "AI generated" : "Extractive"}
                  </span>
                </div>
                <Markdown
                  text={summary.summary}
                  className="text-[13px] text-slate-200"
                />
              </div>
            )}
          </>
        )}

        {file && tab === "extract" && (
          <>
            <button
              disabled={busy}
              onClick={() => run(async () => setExtraction(await api.ai.extract(file)))}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Braces className="h-4 w-4" />}
              Extract structured fields
            </button>
            {extraction && (
              <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  {extraction.detected_type.replace(/_/g, " ")}
                </p>
                <div className="space-y-1.5">
                  {Object.entries(extraction.fields ?? {}).map(([k, v]) => (
                    <div key={k} className="flex items-start justify-between gap-3 text-[12px]">
                      <span className="shrink-0 text-slate-500">{k.replace(/_/g, " ")}</span>
                      <span className="text-right font-medium text-slate-200">{String(v)}</span>
                    </div>
                  ))}
                </div>
                {extraction.risky_clauses && extraction.risky_clauses.length > 0 && (
                  <div className="pt-1">
                    <p className="mb-1 text-[11px] font-medium text-amber-300">Risky clauses</p>
                    <div className="flex flex-wrap gap-1.5">
                      {extraction.risky_clauses.map((c) => (
                        <span key={c} className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[11px] text-amber-200">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {extraction.skills && extraction.skills.length > 0 && (
                  <div className="pt-1">
                    <p className="mb-1 text-[11px] font-medium text-slate-400">Skills</p>
                    <div className="flex flex-wrap gap-1.5">
                      {extraction.skills.map((c) => (
                        <span key={c} className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-2 py-0.5 text-[11px] text-cyan-200">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {file && tab === "chat" && (
          <>
            <div className="space-y-3">
              {history.map((h, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-indigo-500 to-violet-500 px-3.5 py-2 text-xs text-white">
                    {h.q}
                  </div>
                  <div className="w-fit max-w-[95%] rounded-2xl rounded-tl-sm border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-200">
                    <Markdown text={h.a} cites />
                  </div>
                </div>
              ))}
              {chat && chat.citations.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Sources</p>
                  {chat.citations.map((c, i) => (
                    <details key={i} className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2">
                      <summary className="flex cursor-pointer items-center gap-2 text-[11px] text-cyan-300">
                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-500/30 px-1 text-[10px] font-semibold text-indigo-200">
                          {i + 1}
                        </span>
                        <ExternalLink className="h-3 w-3" />
                        <span className="truncate">{c.file}</span>
                        <span className="shrink-0 text-slate-500">· page {c.page}</span>
                      </summary>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{c.snippet}</p>
                    </details>
                  ))}
                </div>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!question.trim() || busy) return;
                run(async () => {
                  const res = await api.ai.chat(file, question);
                  setChat(res);
                  setHistory((h) => [...h, { q: question, a: res.answer }]);
                  setQuestion("");
                });
              }}
              className="flex items-center gap-2"
            >
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask anything about this document…"
                className="flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !question.trim()}
                className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 p-2.5 text-white transition hover:opacity-90 disabled:opacity-40"
                aria-label="Send"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
