"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Circle as CircleIcon,
  Download,
  ImagePlus,
  Loader2,
  MousePointer2,
  PenLine,
  Square,
  Slash,
  Trash2,
  Type,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { applyEditsToPdf, loadPdfDoc, renderPage, type PdfEditElement } from "@/lib/clientPdf";
import { blobFromBytes, downloadBlob } from "@/lib/api";

type Tool = "select" | "text" | "image" | "rect" | "circle" | "line";

const TOOLS: { id: Tool; label: string; icon: typeof Type }[] = [
  { id: "select", label: "Select / Move", icon: MousePointer2 },
  { id: "text", label: "Add text", icon: Type },
  { id: "image", label: "Add image", icon: ImagePlus },
  { id: "rect", label: "Add rectangle", icon: Square },
  { id: "circle", label: "Add circle", icon: CircleIcon },
  { id: "line", label: "Add line (drag)", icon: Slash },
];

let uid = 0;
const nid = () => `e${Date.now()}-${uid++}`;

export default function EditPdfEditor({ file }: { file: File }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [total, setTotal] = useState(1);
  const [scale, setScale] = useState(1);
  const [pageH, setPageH] = useState(1);
  const [tool, setTool] = useState<Tool>("select");
  const [elements, setElements] = useState<Record<number, PdfEditElement[]>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; w: number; h: number } | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const lineDraftRef = useRef<string | null>(null);

  const pageEls = elements[pageNo] ?? [];

  // ---- load the PDF once ----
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

  // ---- redraw the overlay (elements) on top of the base page ----
  const redraw = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const el of pageEls) {
      drawElement(ctx, el, scale, pageH, selected === el.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageEls, scale, pageH, selected]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  // ---- render the current page into the base canvas ----
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    (async () => {
      try {
        const page = await doc.getPage(pageNo);
        const vp1 = page.getViewport({ scale: 1 });
        const wrap = wrapRef.current;
        const availW = Math.max(280, (wrap?.clientWidth ?? 720) - 32);
        const availH = Math.max(360, (wrap?.clientHeight ?? 520) - 16);
        const s = Math.min(availW / vp1.width, availH / vp1.height);
        const vp = page.getViewport({ scale: s });
        const base = baseRef.current;
        const overlay = overlayRef.current;
        if (!base || !overlay) return;
        base.width = overlay.width = Math.floor(vp.width);
        base.height = overlay.height = Math.floor(vp.height);
        setScale(s);
        setPageH(vp1.height);
        await renderPage(page, base, s);
        if (cancelled) return;
        redraw();
      } catch {
        setErr("Could not render this page.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, pageNo]);

  // ---- helpers ----
  const setPageElements = (els: PdfEditElement[]) =>
    setElements((prev) => ({ ...prev, [pageNo]: els }));

  const canvasPoint = (e: React.PointerEvent) => {
    const rect = overlayRef.current!.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    return { cx, cy, px: cx / scale, py: pageH - cy / scale };
  };

  const hitTest = (px: number, py: number): PdfEditElement | null => {
    for (let i = pageEls.length - 1; i >= 0; i--) {
      const el = pageEls[i];
      const pad = 6 / scale;
      if (el.type === "line") {
        const x1 = el.x, y1 = el.y, x2 = el.x2 ?? el.x, y2 = el.y2 ?? el.y;
        const d = Math.abs((y2 - y1) * px - (x2 - x1) * py + x2 * y1 - y2 * x1) /
          Math.hypot(x2 - x1, y2 - y1 || 1);
        if (d < pad + 3 / scale) return el;
        continue;
      }
      if (el.type === "circle") {
        const r = (el.radiusX ?? 55) + pad;
        if (Math.hypot(px - el.x, py - el.y) < r) return el;
        continue;
      }
      const w = el.type === "text" ? (el.text?.length ?? 8) * (el.sizePt ?? 16) * 0.55 : (el.width ?? 120);
      const h = el.type === "text" ? (el.sizePt ?? 16) * 1.3 : (el.height ?? 80);
      if (px >= el.x - pad && px <= el.x + w + pad && py >= el.y - h - pad && py <= el.y + pad) return el;
    }
    return null;
  };

  const insertAt = (px: number, py: number) => {
    if (tool === "text") {
      setPageElements([...pageEls, { id: nid(), type: "text", x: px, y: py, text: "Text", sizePt: 16, color: "#111827" }]);
      return;
    }
    if (tool === "rect") {
      setPageElements([...pageEls, { id: nid(), type: "rect", x: px - 70, y: py - 45, width: 140, height: 90, color: "#6366f1" }]);
      return;
    }
    if (tool === "circle") {
      setPageElements([...pageEls, { id: nid(), type: "circle", x: px, y: py, radiusX: 55, radiusY: 55, color: "#22d3ee" }]);
      return;
    }
    if (tool === "image" && pendingImage) {
      const w = Math.min(240, pendingImage.w);
      const h = (w * pendingImage.h) / pendingImage.w;
      setPageElements([
        ...pageEls,
        { id: nid(), type: "image", x: px - w / 2, y: py - h / 2, width: w, height: h, imageDataUrl: pendingImage.dataUrl },
      ]);
      setPendingImage(null);
    }
  };

  const updateEl = (id: string, patch: Partial<PdfEditElement>) => {
    setPageElements(pageEls.map((el) => (el.id === id ? { ...el, ...patch } : el)));
  };

  const removeSelected = () => {
    if (!selected) return;
    setPageElements(pageEls.filter((el) => el.id !== selected));
    setSelected(null);
  };

  // keyboard: delete selected element (unless typing in an input)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        const t = e.target as HTMLElement;
        if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
        e.preventDefault();
        removeSelected();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, pageEls]);

  // ---- pointer handling ----
  const onPointerDown = (e: React.PointerEvent) => {
    const { px, py } = canvasPoint(e);
    if (tool === "line") {
      const el: PdfEditElement = { id: nid(), type: "line", x: px, y: py, x2: px + 1, y2: py, color: "#111827" };
      lineDraftRef.current = el.id;
      setPageElements([...pageEls, el]);
      setSelected(el.id);
      return;
    }
    if (tool === "select") {
      const hit = hitTest(px, py);
      if (hit) {
        setSelected(hit.id);
        dragRef.current = { id: hit.id, dx: hit.x - px, dy: hit.y - py, moved: false };
      } else {
        setSelected(null);
      }
      return;
    }
    insertAt(px, py);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const { px, py } = canvasPoint(e);
    if (lineDraftRef.current) {
      updateEl(lineDraftRef.current, { x2: px, y2: py });
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    const el = pageEls.find((x) => x.id === drag.id);
    if (!el) return;
    drag.moved = true;
    if (el.type === "line") {
      const dx = px - (drag.dx + el.x);
      const dy = py - (drag.dy + el.y);
      updateEl(el.id, { x: el.x + dx, y: el.y + dy, x2: (el.x2 ?? el.x) + dx, y2: (el.y2 ?? el.y) + dy });
    } else {
      updateEl(el.id, { x: px + drag.dx, y: py + drag.dy });
    }
  };

  const onPointerUp = () => {
    lineDraftRef.current = null;
    dragRef.current = null;
  };

  // ---- export ----
  const onDownload = async () => {
    setBusy(true);
    setErr(null);
    try {
      const bytes = await applyEditsToPdf(file, elements);
      downloadBlob(blobFromBytes(bytes, "application/pdf"), file.name.replace(/\.\w+$/, "") + "-edited.pdf");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save the edited PDF.");
    } finally {
      setBusy(false);
    }
  };

  const selectedEl = pageEls.find((el) => el.id === selected) ?? null;

  return (
    <div className="mt-4 space-y-3">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.02] p-2">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTool(t.id)}
            title={t.label}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              tool === t.id
                ? "bg-gradient-to-r from-indigo-500/30 to-cyan-400/15 text-cyan-200"
                : "text-slate-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <t.icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
        <div className="mx-1 h-5 w-px bg-white/10" />
        <div className="flex items-center gap-1 text-xs text-slate-400">
          <button
            onClick={() => setPageNo((p) => Math.max(1, p - 1))}
            disabled={pageNo <= 1}
            className="rounded-lg p-1.5 transition hover:bg-white/10 disabled:opacity-30"
            aria-label="Previous page"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <span className="whitespace-nowrap px-1 text-[11px]">
            {pageNo} / {total}
          </span>
          <button
            onClick={() => setPageNo((p) => Math.min(total, p + 1))}
            disabled={pageNo >= total}
            className="rounded-lg p-1.5 transition hover:bg-white/10 disabled:opacity-30"
            aria-label="Next page"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mx-1 h-5 w-px bg-white/10" />
        <button
          onClick={removeSelected}
          disabled={!selected}
          title="Delete selected element"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={onDownload}
          disabled={busy}
          className="ml-auto flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Download edited PDF
        </button>
      </div>

      {/* selected text: edit content + size */}
      {selectedEl?.type === "text" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Type className="h-3.5 w-3.5 text-indigo-300" /> Text
          </span>
          <input
            value={selectedEl.text ?? ""}
            onChange={(e) => updateEl(selectedEl.id, { text: e.target.value })}
            className="min-w-[160px] flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-400/60 focus:outline-none"
          />
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
            Size
            <input
              type="number"
              min={8}
              max={120}
              value={Math.round(selectedEl.sizePt ?? 16)}
              onChange={(e) => updateEl(selectedEl.id, { sizePt: parseInt(e.target.value, 10) || 16 })}
              className="w-16 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-xs text-slate-200 focus:border-indigo-400/60 focus:outline-none"
            />
          </label>
        </div>
      )}

      {/* canvas stage */}
      <div
        ref={wrapRef}
        className="relative flex min-h-[420px] items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#0d1424]/60 p-4"
      >
        <canvas ref={baseRef} className="max-w-full rounded-sm shadow-2xl shadow-black/50" />
        <canvas
          ref={overlayRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          className="absolute cursor-crosshair touch-none"
          style={{ width: baseRef.current?.width, height: baseRef.current?.height }}
        />
      </div>

      {pendingImage && (
        <p className="rounded-xl border border-cyan-400/25 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">
          Click anywhere on the page to place the image.
        </p>
      )}
      {err && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</p>}

      <input
        ref={imgInputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              setPendingImage({ dataUrl: String(reader.result), w: img.width, h: img.height });
              setTool("image");
            };
            img.src = String(reader.result);
          };
          reader.readAsDataURL(f);
        }}
      />
      {/* image tool click opens the picker when no image is pending */}
      {tool === "image" && !pendingImage && (
        <button
          onClick={() => imgInputRef.current?.click()}
          className="w-full rounded-xl border border-dashed border-white/15 bg-white/[0.02] py-3 text-xs text-slate-400 transition hover:border-cyan-400/40 hover:text-cyan-200"
        >
          <ImagePlus className="mr-1.5 inline h-3.5 w-3.5" />
          Choose an image to place on the page
        </button>
      )}
    </div>
  );
}

/** Draw one element onto the overlay canvas (canvas coords, top-left origin). */
function drawElement(
  ctx: CanvasRenderingContext2D,
  el: PdfEditElement,
  scale: number,
  pageH: number,
  selected: boolean,
) {
  const top = (y: number) => pageH * scale - y * scale;
  ctx.save();
  ctx.lineWidth = selected ? 2 : 1.2;
  ctx.strokeStyle = selected ? "#f59e0b" : "rgba(30,41,59,0.9)";
  ctx.setLineDash(selected ? [6, 4] : []);

  switch (el.type) {
    case "text": {
      const size = (el.sizePt ?? 16) * scale;
      ctx.font = `${size}px Helvetica, Arial, sans-serif`;
      ctx.fillStyle = el.color ?? "#111827";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(el.text ?? "", el.x * scale, top(el.y));
      break;
    }
    case "image": {
      const img = new Image();
      img.src = el.imageDataUrl ?? "";
      const w = (el.width ?? 100) * scale;
      const h = (el.height ?? 100) * scale;
      ctx.drawImage(img, el.x * scale, top(el.y) - h, w, h);
      ctx.strokeRect(el.x * scale, top(el.y) - h, w, h);
      break;
    }
    case "rect": {
      const x = el.x * scale;
      const y = top(el.y) - (el.height ?? 80) * scale;
      const w = (el.width ?? 120) * scale;
      const h = (el.height ?? 80) * scale;
      ctx.fillStyle = (el.color ?? "#6366f1") + "cc";
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      break;
    }
    case "circle": {
      const cx = el.x * scale;
      const cy = top(el.y);
      ctx.fillStyle = (el.color ?? "#22d3ee") + "cc";
      ctx.beginPath();
      ctx.ellipse(cx, cy, (el.radiusX ?? 55) * scale, (el.radiusY ?? 55) * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "line": {
      ctx.beginPath();
      ctx.moveTo(el.x * scale, top(el.y));
      ctx.lineTo((el.x2 ?? el.x) * scale, top((el.y2 ?? el.y)));
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}
