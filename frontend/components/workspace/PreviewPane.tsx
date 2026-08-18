"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, File } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadPdfDoc, renderPage } from "@/lib/clientPdf";

interface Props {
  file: File | null;
}

export default function PreviewPane({ file }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    docRef.current?.destroy();
    docRef.current = null;
    setDoc(null);
    setPage(1);
    setError(null);
    if (!file) return;
    setLoading(true);
    (async () => {
      try {
        const d = await loadPdfDoc(await file.arrayBuffer());
        if (!cancelled) {
          docRef.current = d;
          setDoc(d);
        } else {
          d.destroy();
        }
      } catch {
        if (!cancelled) setError("Preview unavailable for this file.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      docRef.current?.destroy();
      docRef.current = null;
    };
  }, [file]);

  const draw = useCallback(async () => {
    if (!doc || !canvasRef.current) return;
    const p = await doc.getPage(page);
    await renderPage(p, canvasRef.current, 1.35);
  }, [doc, page]);

  useEffect(() => {
    draw();
  }, [draw]);

  if (!file) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 text-slate-500">
          <File className="h-6 w-6" />
        </div>
        <p className="max-w-[200px] text-xs text-slate-500">
          Select a PDF to preview it here
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/5 px-4 py-2.5">
        <span className="truncate text-xs font-medium text-slate-300">{file.name}</span>
        {doc && (
          <span className="flex items-center gap-2 text-xs text-slate-400">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="rounded-md p-1 transition hover:bg-white/10 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            {page} / {doc.numPages}
            <button
              onClick={() => setPage((p) => Math.min(doc.numPages, p + 1))}
              disabled={page >= doc.numPages}
              className="rounded-md p-1 transition hover:bg-white/10 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </span>
        )}
      </div>
      <div className="flex flex-1 items-start justify-center overflow-auto p-4">
        {loading && <p className="mt-10 text-xs text-slate-500">Loading preview…</p>}
        {error && <p className="mt-10 text-xs text-rose-400">{error}</p>}
        <canvas
          ref={canvasRef}
          className="max-w-full rounded-lg border border-white/10 shadow-2xl shadow-black/50"
        />
      </div>
    </div>
  );
}
