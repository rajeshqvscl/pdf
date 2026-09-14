"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, Loader2 } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { extractPagesToPdf, extractPagesToZip, loadPdfDoc, renderPage } from "@/lib/clientPdf";
import { blobFromBytes, downloadBlob } from "@/lib/api";

export default function ExtractPages({ file }: { file: File }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<"single" | "zip">("single");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = await loadPdfDoc(await file.arrayBuffer());
        if (cancelled) {
          d.destroy();
          return;
        }
        setDoc(d);
        setSelected(new Set(Array.from({ length: d.numPages }, (_, i) => i + 1)));
      } catch {
        setErr("Could not read this PDF.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  const total = doc?.numPages ?? 0;
  const count = selected.size;

  const toggle = (p: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(Array.from({ length: total }, (_, i) => i + 1)));
  const selectNone = () => setSelected(new Set());

  const onDownload = async () => {
    if (count === 0) {
      setErr("Select at least one page first.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const pages = Array.from(selected).sort((a, b) => a - b);
      if (mode === "single") {
        const bytes = await extractPagesToPdf(file, pages);
        downloadBlob(blobFromBytes(bytes, "application/pdf"), file.name.replace(/\.\w+$/, "") + "-extracted.pdf");
      } else {
        const bytes = await extractPagesToZip(file, pages);
        downloadBlob(blobFromBytes(bytes, "application/zip"), file.name.replace(/\.\w+$/, "") + "-pages.zip");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not extract the pages.");
    } finally {
      setBusy(false);
    }
  };

  const thumbnails = useMemo(() => Array.from({ length: total }, (_, i) => i + 1), [total]);

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-primary-soft">
          {count} of {total} pages selected
        </span>
        <button onClick={selectAll} className="rounded-lg border border-edge px-2.5 py-1 text-[11px] text-primary-soft transition hover:bg-surface-2">
          Select all
        </button>
        <button onClick={selectNone} className="rounded-lg border border-edge px-2.5 py-1 text-[11px] text-primary-soft transition hover:bg-surface-2">
          Select none
        </button>
        <div className="mx-1 h-5 w-px bg-surface-2" />
        <div className="flex items-center gap-1.5 text-[11px] text-muted">
          {[
            { v: "single", label: "One PDF" },
            { v: "zip", label: "Separate PDFs (ZIP)" },
          ].map((o) => (
            <button
              key={o.v}
              onClick={() => setMode(o.v as "single" | "zip")}
              className={`rounded-lg border px-2.5 py-1 transition ${
                mode === o.v
                  ? "border-indigo-400/50 bg-indigo-500/15 text-indigo-200"
                  : "border-edge text-muted hover:text-primary"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <button
          onClick={onDownload}
          disabled={busy || count === 0}
          className="ml-auto flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Extract {count > 0 ? `(${count})` : ""}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        {thumbnails.map((p) => (
          <PageThumb key={p} pageNo={p} doc={doc} selected={selected.has(p)} onToggle={() => toggle(p)} />
        ))}
      </div>

      {err && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</p>}
    </div>
  );
}

function PageThumb({
  pageNo,
  doc,
  selected,
  onToggle,
}: {
  pageNo: number;
  doc: PDFDocumentProxy | null;
  selected: boolean;
  onToggle: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!doc) return;
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      async (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        io.disconnect();
        try {
          const page = await doc.getPage(pageNo);
          if (cancelled || !el.isConnected) return;
          await renderPage(page, el, 0.35);
        } catch {
          /* thumbnail not critical */
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [doc, pageNo]);

  return (
    <button
      onClick={onToggle}
      className={`group relative aspect-[3/4] overflow-hidden rounded-xl border-2 transition ${
        selected
          ? "border-indigo-400 bg-indigo-500/10"
          : "border-edge bg-surface-2 hover:border-edge"
      }`}
    >
      <canvas ref={ref} className="h-full w-full object-contain" />
      {!doc && <Loader2 className="absolute inset-0 m-auto h-4 w-4 animate-spin text-muted" />}
      <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
        {pageNo}
      </span>
      <span
        className={`absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full border transition ${
          selected
            ? "border-indigo-300 bg-indigo-500 text-primary"
            : "border-edge bg-black/40 text-transparent group-hover:text-primary/50"
        }`}
      >
        <Check className="h-3 w-3" />
      </span>
    </button>
  );
}
