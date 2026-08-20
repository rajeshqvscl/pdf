"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2, RotateCcw } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { cropPdf, loadPdfDoc, renderPage } from "@/lib/clientPdf";
import { blobFromBytes, downloadBlob } from "@/lib/api";

/** Crop region in normalized page coords: (x0,y0) top-left, (x1,y1) bottom-right, 0..1. */
export type CropRegion = { x0: number; y0: number; x1: number; y1: number };

const MIN_W = 0.05;
const MIN_H = 0.05;
const HANDLE = 8;

type DragState = {
  kind: "move" | "resize";
  corner?: string;
  startX: number;
  startY: number;
  origin: CropRegion;
};

const val = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function CropEditor({ file }: { file: File }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [total, setTotal] = useState(1);
  const [crop, setCrop] = useState<CropRegion>({ x0: 0, y0: 0, x1: 1, y1: 1 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<DragState | null>(null);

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
        setTotal(d.numPages);
      } catch {
        setErr("Could not read this PDF.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  // ---- render current page into the base canvas, sized to fit the container ----
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    (async () => {
      try {
        const page = await doc.getPage(pageNo);
        const vp1 = page.getViewport({ scale: 1 });
        const wrap = wrapRef.current;
        const availW = Math.max(240, (wrap?.clientWidth ?? 680) - 16);
        const availH = Math.max(320, (wrap?.clientHeight ?? 480) - 16);
        const s = Math.min(availW / vp1.width, availH / vp1.height);
        const vp = page.getViewport({ scale: s });
        const base = baseRef.current;
        const overlay = overlayRef.current;
        if (!base || !overlay) return;
        base.width = overlay.width = Math.floor(vp.width);
        base.height = overlay.height = Math.floor(vp.height);
        await renderPage(page, base, s);
        if (!cancelled) redraw();
      } catch {
        setErr("Could not render this page.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, pageNo]);

  // ---- draw dimmed page + crop box + handles ----
  const redraw = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const x = crop.x0 * W;
    const y = crop.y0 * H;
    const w = (crop.x1 - crop.x0) * W;
    const h = (crop.y1 - crop.y0) * H;

    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(x, y, w, h);
    ctx.fillStyle = "rgba(2, 6, 23, 0.55)";
    ctx.fill("evenodd");

    ctx.strokeStyle = "#818cf8";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);

    const pts: [number, number][] = [
      [x, y],
      [x + w, y],
      [x, y + h],
      [x + w, y + h],
      [x + w / 2, y],
      [x + w / 2, y + h],
      [x, y + h / 2],
      [x + w, y + h / 2],
    ];
    ctx.fillStyle = "#ffffff";
    for (const [hx, hy] of pts) {
      ctx.fillRect(hx - HANDLE / 2, hy - HANDLE / 2, HANDLE, HANDLE);
      ctx.strokeStyle = "#6366f1";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(hx - HANDLE / 2, hy - HANDLE / 2, HANDLE, HANDLE);
    }
  }, [crop]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  // ---- pointer interactions ----
  const toCanvas = (e: React.PointerEvent) => {
    const canvas = overlayRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const hitHandle = (x: number, y: number): string | null => {
    const c = crop;
    const W = overlayRef.current!.width;
    const H = overlayRef.current!.height;
    const pts: Record<string, [number, number]> = {
      tl: [c.x0 * W, c.y0 * H],
      tr: [c.x1 * W, c.y0 * H],
      bl: [c.x0 * W, c.y1 * H],
      br: [c.x1 * W, c.y1 * H],
      tc: [((c.x0 + c.x1) / 2) * W, c.y0 * H],
      bc: [((c.x0 + c.x1) / 2) * W, c.y1 * H],
      ml: [c.x0 * W, ((c.y0 + c.y1) / 2) * H],
      mr: [c.x1 * W, ((c.y0 + c.y1) / 2) * H],
    };
    for (const [name, [hx, hy]] of Object.entries(pts)) {
      if (Math.abs(x - hx) <= HANDLE / 2 + 2 && Math.abs(y - hy) <= HANDLE / 2 + 2) return name;
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!overlayRef.current) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const { x, y } = toCanvas(e);
    const handle = hitHandle(x, y);
    const c = crop;
    const W = overlayRef.current.width;
    const H = overlayRef.current.height;
    if (handle) {
      dragRef.current = { kind: "resize", corner: handle, startX: x, startY: y, origin: { ...c } };
      return;
    }
    const inBox =
      x >= c.x0 * W - HANDLE && x <= c.x1 * W + HANDLE && y >= c.y0 * H - HANDLE && y <= c.y1 * H + HANDLE;
    if (inBox) {
      dragRef.current = { kind: "move", startX: x, startY: y, origin: { ...c } };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !overlayRef.current) return;
    const { x, y } = toCanvas(e);
    const W = overlayRef.current.width;
    const H = overlayRef.current.height;
    const o = drag.origin;
    const dx = (x - drag.startX) / W;
    const dy = (y - drag.startY) / H;

    if (drag.kind === "move") {
      const nw = o.x1 - o.x0;
      const nh = o.y1 - o.y0;
      const x0 = val(o.x0 + dx, 0, 1 - nw);
      const y0 = val(o.y0 + dy, 0, 1 - nh);
      setCrop({ x0, y0, x1: x0 + nw, y1: y0 + nh });
      return;
    }

    const next = { ...o };
    switch (drag.corner) {
      case "tl":
        next.x0 = val(o.x0 + dx, 0, o.x1 - MIN_W);
        next.y0 = val(o.y0 + dy, 0, o.y1 - MIN_H);
        break;
      case "tr":
        next.x1 = val(o.x1 + dx, o.x0 + MIN_W, 1);
        next.y0 = val(o.y0 + dy, 0, o.y1 - MIN_H);
        break;
      case "bl":
        next.x0 = val(o.x0 + dx, 0, o.x1 - MIN_W);
        next.y1 = val(o.y1 + dy, o.y0 + MIN_H, 1);
        break;
      case "br":
        next.x1 = val(o.x1 + dx, o.x0 + MIN_W, 1);
        next.y1 = val(o.y1 + dy, o.y0 + MIN_H, 1);
        break;
      case "ml":
        next.x0 = val(o.x0 + dx, 0, o.x1 - MIN_W);
        break;
      case "mr":
        next.x1 = val(o.x1 + dx, o.x0 + MIN_W, 1);
        break;
      case "tc":
        next.y0 = val(o.y0 + dy, 0, o.y1 - MIN_H);
        break;
      case "bc":
        next.y1 = val(o.y1 + dy, o.y0 + MIN_H, 1);
        break;
    }
    setCrop(next);
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const apply = async () => {
    setBusy(true);
    setErr(null);
    try {
      const margins = {
        top: crop.y0 * 100,
        bottom: (1 - crop.y1) * 100,
        left: crop.x0 * 100,
        right: (1 - crop.x1) * 100,
      };
      const bytes = await cropPdf(file, margins);
      downloadBlob(blobFromBytes(bytes, "application/pdf"), file.name.replace(/\.\w+$/, "") + "-cropped.pdf");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not crop the PDF.");
    } finally {
      setBusy(false);
    }
  };

  const dims = {
    w: ((crop.x1 - crop.x0) * 100).toFixed(0),
    h: ((crop.y1 - crop.y0) * 100).toFixed(0),
  };

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setPageNo((p) => Math.max(1, p - 1))}
          disabled={pageNo <= 1}
          className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 transition hover:bg-white/10 disabled:opacity-30"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        <span className="text-xs text-slate-300">
          {pageNo} / {total}
        </span>
        <button
          onClick={() => setPageNo((p) => Math.min(total, p + 1))}
          disabled={pageNo >= total}
          className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 transition hover:bg-white/10 disabled:opacity-30"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
        <div className="mx-1 h-5 w-px bg-white/10" />
        <span className="text-[11px] text-slate-400">
          {dims.w}% × {dims.h}% of page
        </span>
        <button
          onClick={() => setCrop({ x0: 0, y0: 0, x1: 1, y1: 1 })}
          className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 transition hover:bg-white/10"
        >
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
        <button
          onClick={apply}
          disabled={busy}
          className="ml-auto flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Crop PDF
        </button>
      </div>

      <p className="text-[11px] text-slate-500">
        Drag the box to move it · drag the white handles to resize. The crop applies to all {total} page
        {total === 1 ? "" : "s"}.
      </p>

      <div
        ref={wrapRef}
        className="relative flex max-h-[70vh] min-h-[320px] items-start justify-center overflow-auto rounded-2xl border border-white/10 bg-[#0a0f1c] p-2"
      >
        <div className="relative">
          <canvas ref={baseRef} className="block rounded-lg" />
          <canvas
            ref={overlayRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute inset-0 cursor-move touch-none"
          />
        </div>
      </div>

      {err && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</p>}
    </div>
  );
}