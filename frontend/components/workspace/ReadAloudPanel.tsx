"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { extractText } from "@/lib/clientPdf";

export default function ReadAloudPanel({ file }: { file: File }) {
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState(1);
  const [voiceName, setVoiceName] = useState<string>("");
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const t = await extractText(file);
        if (cancelled) return;
        setText(t.trim());
        if (!t.trim()) setErr("No readable text found in this PDF.");
      } catch {
        if (!cancelled) setErr("Could not extract text from this PDF.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      speechSynthesis.cancel();
    };
  }, [file]);

  useEffect(() => {
    const voices = speechSynthesis.getVoices();
    if (voices.length > 0) setVoiceName(voices[0].name);
    const onChanged = () => {
      const v = speechSynthesis.getVoices();
      if (v.length > 0) setVoiceName(v[0].name);
    };
    speechSynthesis.addEventListener?.("voiceschanged", onChanged);
    return () => speechSynthesis.removeEventListener?.("voiceschanged", onChanged);
  }, []);

  const speak = () => {
    if (!text || !("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate;
    u.onend = () => {
      setSpeaking(false);
      setPaused(false);
    };
    u.onerror = () => {
      setSpeaking(false);
      setPaused(false);
    };
    utteranceRef.current = u;
    speechSynthesis.speak(u);
    setSpeaking(true);
    setPaused(false);
  };

  const pause = () => {
    speechSynthesis.pause();
    setPaused(true);
  };
  const resume = () => {
    speechSynthesis.resume();
    setPaused(false);
  };
  const stop = () => {
    speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
  };

  if (loading) {
    return (
      <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Extracting text…
      </div>
    );
  }
  if (err) {
    return <p className="mt-4 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</p>;
  }

  const speakingNow = speaking && !paused;

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={speakingNow ? pause : speaking && paused ? resume : speak}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90"
        >
          {speakingNow ? (
            <>
              <Pause className="h-3.5 w-3.5" /> Pause
            </>
          ) : speaking && paused ? (
            <>
              <Play className="h-3.5 w-3.5" /> Resume
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" /> Read aloud
            </>
          )}
        </button>
        <button
          onClick={stop}
          disabled={!speaking}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300 transition hover:bg-white/5 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Stop
        </button>
        <label className="ml-auto flex items-center gap-2 text-[11px] text-slate-400">
          Speed
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.25}
            value={rate}
            onChange={(e) => setRate(parseFloat(e.target.value))}
            className="w-24 accent-indigo-500"
          />
          <span className="w-8 text-slate-300">{rate.toFixed(2)}×</span>
        </label>
      </div>

      {voiceName && (
        <p className="text-[11px] text-slate-500">
          Voice: <span className="text-slate-400">{voiceName}</span> — reading {(text ?? "").length.toLocaleString()} characters
        </p>
      )}

      <div className="max-h-56 overflow-auto rounded-xl border border-white/10 bg-white/[0.02] p-3">
        <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-slate-400">{text ?? ""}</p>
      </div>
    </div>
  );
}
