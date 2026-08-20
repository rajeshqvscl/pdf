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

const COLORS = ["#111827", "#dc2626", "#ea580c", "#16a34a", "#2563eb", "#7c3aed", "#db2777", "#f59e0b"];
const HANDLE = 9; // resize handle size in px
const MIN = 14; // min shape size in PDF points

/** Element bounding box in PDF coords (y grows up). */
type BBox = { x0: number; y0: number; x1: number; y1: number };

type DragState =
  | { kind: "draw"; elId: string; sx: number; sy: number }
  | { kind: "draw-line"; elId: string }
  | { kind: "move"; elId: string; offX: number; offY: number; moved: boolean }
  | { kind: "resize"; elId: string; handle: string; origin: BBox; startX: number; startY: number };

let uid = 0;
const nid = () => `e${Date.now()}-${uid++}`;

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

function elBBox(el: PdfEditElement): BBox {
  switch (el.type) {
    case "rect": {
      const w = el.width ?? 120;
      const h = el.height ?? 80;
      return { x0: el.x, y0: el.y, x1: el.x + w, y1: el.y + h };
    }
    case "image": {
      const w = el.width ?? 100;
      const h = el.height ?? 100;
      return { x0: el.x, y0: el.y, x1: el.x + w, y1: el.y + h };
    }
    case "circle": {
      const r = Math.max(el.radiusX ?? 55, el.radiusY ?? 55);
      return { x0: el.x - r, y0: el.y - r, x1: el.x + r, y1: el.y + r };
    }
    case "text": {
      const size = el.sizePt ?? 16;
      const w = Math.max((el.text?.length ?? 4), 2) * size * 0.55;
      const h = size * 1.3;
      return { x0: el.x, y0: el.y - h, x1: el.x + w, y1: el.y };
    }
    case "line": {
      const x2 = el.x2 ?? el.x;
      const y2 = el.y2 ?? el.y;
      return {
        x0: Math.min(el.x, x2),
        y0: Math.min(el.y, y2),
        x1: Math.max(el.x, x2),
        y1: Math.max(el.y, y2),
      };
    }
  }
}

function elFromBBox(el: PdfEditElement, b: BBox): PdfEditElement {
  switch (el.type) {
    case "rect":
    case "image":
      return { ...el, x: b.x0, y: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 };
    case "circle":
      return {
        ...el,
        x: (b.x0 + b.x1) / 2,
        y: (b.y0 + b.y1) / 2,
        radiusX: (b.x1 - b.x0) / 2,
        radiusY: (b.y1 - b.y0) / 2,
      };
    case "text":
      return { ...el, x: b.x0, y: b.y1, sizePt: Math.round((b.y1 - b.y0) / 1.3) };
    case "line":
      return { ...el, x: b.x0, y: b.y0, x2: b.x1, y2: b.y1 };
  }
}

function resizeBBox(origin: BBox, handle: string, dx: number, dy: number): BBox {
  const b = { ...origin };
  if (handle.includes("w")) b.x0 = origin.x0 + dx;
  if (handle.includes("e")) b.x1 = origin.x1 + dx;
  if (handle.includes("s")) b.y0 = origin.y0 + dy;
  if (handle.includes("n")) b.y1 = origin.y1 + dy;
  if (b.x1 - b.x0 < MIN) b.x1 = b.x0 + MIN;
  if (b.y1 - b.y0 < MIN) b.y1 = b.y0 + MIN;
  return b;
}

export default function EditPdfEditor({ file }: { file: File }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [total, setTotal] = useState(1);
  const [scale, setScale] = useState(1);
  const [pageH, setPageH] = useState(1);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState("#111827");
  const [elements, setElements] = useState<Record<number, PdfEditElement[]>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; w: number; h: number } | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);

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

  // ---- redraw the overlay (elements + selection) on top of the base page ----
  const redraw = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const el of pageEls) {
      drawElement(ctx, el, scale, pageH);
    }
    if (selected) {
      const el = pageEls.find((e) => e.id === selected);
      if (el) drawSelection(ctx, el, scale, pageH);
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

  // ---- helpers ----
  const setPageElements = (els: PdfEditElement[]) => setElements((prev) => ({ ...prev, [pageNo]: els }));

  const toPdfPoint = (e: React.PointerEvent) => {
    const rect = overlayRef.current!.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    return { px: cx / scale, py: pageH - cy / scale };
  };

  const hitTest = (px: number, py: number): PdfEditElement | null => {
    for (let i = pageEls.length - 1; i >= 0; i--) {
      const el = pageEls[i];
      const pad = 6 / scale;
      const b = elBBox(el);
      if (el.type === "line") {
        const d =
          Math.abs((b.y1 - b.y0) * px - (b.x1 - b.x0) * py + b.x1 * b.y0 - b.y1 * b.x0) /
          Math.hypot(b.x1 - b.x0, b.y1 - b.y0 || 1);
        if (d < pad + 3 / scale) return el;
        continue;
      }
      if (px >= b.x0 - pad && px <= b.x1 + pad && py >= b.y0 - pad && py <= b.y1 + pad) return el;
    }
    return null;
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
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const { px, py } = toPdfPoint(e);

    if (tool === "rect" || tool === "circle") {
      const el: PdfEditElement =
        tool === "rect"
          ? { id: nid(), type: "rect", x: px, y: py, width: 1, height: 1, color }
          : { id: nid(), type: "circle", x: px, y: py, radiusX: 1, radiusY: 1, color };
      setPageElements([...pageEls, el]);
      setSelected(el.id);
      dragRef.current = { kind: "draw", elId: el.id, sx: px, sy: py };
      return;
    }
    if (tool === "line") {
      const el: PdfEditElement = { id: nid(), type: "line", x: px, y: py, x2: px + 1, y2: py, color };
      setPageElements([...pageEls, el]);
      setSelected(el.id);
      dragRef.current = { kind: "draw-line", elId: el.id };
      return;
    }
    if (tool === "text") {
      const el: PdfEditElement = { id: nid(), type: "text", x: px, y: py, text: "Text", sizePt: 16, color };
      setPageElements([...pageEls, el]);
      setSelected(el.id);
      return;
    }
    if (tool === "image" && pendingImage) {
      const w = Math.min(240, pendingImage.w);
      const h = (w * pendingImage.h) / pendingImage.w;
      const el: PdfEditElement = {
        id: nid(),
        type: "image",
        x: px - w / 2,
        y: py - h / 2,
        width: w,
        height: h,
        imageDataUrl: pendingImage.dataUrl,
      };
      setPageElements([...pageEls, el]);
      setSelected(el.id);
      setPendingImage(null);
      return;
    }
    if (tool === "select") {
      // 1) resize handle of the selected element?
      if (selected) {
        const el = pageEls.find((x) => x.id === selected);
        if (el) {
          const handle = hitHandle(el, px, py, scale, pageH);
          if (handle) {
            dragRef.current = {
              kind: "resize",
              elId: el.id,
              handle,
              origin: elBBox(el),
              startX: px,
              startY: py,
            };
            return;
          }
        }
      }
      // 2) element body → move
      const hit = hitTest(px, py);
      if (hit) {
        setSelected(hit.id);
        dragRef.current = { kind: "move", elId: hit.id, offX: hit.x - px, offY: hit.y - py, moved: false };
      } else {
        setSelected(null);
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const { px, py } = toPdfPoint(e);

    if (drag.kind === "draw") {
      const b: BBox = {
        x0: Math.min(drag.sx, px),
        y0: Math.min(drag.sy, py),
        x1: Math.max(drag.sx, px),
        y1: Math.max(drag.sy, py),
      };
      const el = pageEls.find((x) => x.id === drag.elId);
      if (el) updateEl(el.id, elFromBBox(el, b));
      return;
    }
    if (drag.kind === "draw-line") {
      updateEl(drag.elId, { x2: px, y2: py });
      return;
    }
    const el = pageEls.find((x) => x.id === drag.elId);
    if (!el) return;

    if (drag.kind === "move") {
      drag.moved = true;
      if (el.type === "line") {
        const dx = px - (drag.offX + el.x);
        const dy = py - (drag.offY + el.y);
        updateEl(el.id, { x: el.x + dx, y: el.y + dy, x2: (el.x2 ?? el.x) + dx, y2: (el.y2 ?? el.y) + dy });
      } else {
        updateEl(el.id, { x: px + drag.offX, y: py + drag.offY });
      }
      return;
    }
    if (drag.kind === "resize") {
      const dx = px - drag.startX;
      const dy = py - drag.startY;
      const b = resizeBBox(drag.origin, drag.handle, dx, dy);
      updateEl(el.id, elFromBBox(el, b));
    }
  };

  const onPointerUp = () => {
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
  const showColor = tool === "rect" || tool === "circle" || tool === "line" || tool === "text" || !!selectedEl;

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

      {/* color swatches */}
      {showColor && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <span className="text-[11px] font-medium text-slate-400">
            {selectedEl ? "Element color" : "New element color"}
          </span>
          <div className="flex items-center gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => {
                  if (selectedEl) updateEl(selectedEl.id, { color: c });
                  setColor(c);
                }}
                title={c}
                className={`h-6 w-6 rounded-full border-2 transition ${
                  (selectedEl ? selectedEl.color : color) === c
                    ? "border-white scale-110"
                    : "border-white/20 hover:border-white/60"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <span className="ml-2 text-[10px] text-slate-600">Shapes &amp; text only</span>
        </div>
      )}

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
        <div className="relative">
          <canvas ref={baseRef} className="block max-w-full rounded-sm shadow-2xl shadow-black/50" />
          <canvas
            ref={overlayRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className={`absolute inset-0 touch-none ${
              tool === "select" ? "cursor-default" : "cursor-crosshair"
            }`}
          />
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        Click to place text · drag to draw shapes &amp; lines · select tool = move or resize (white handles) ·
        click an element to edit its color.
      </p>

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

/** Convert an element bbox into canvas px and test a pointer (PDF coords) against its handles. */
function hitHandle(el: PdfEditElement, px: number, py: number, scale: number, pageH: number): string | null {
  const b = elBBox(el);
  const x0 = b.x0 * scale;
  const x1 = b.x1 * scale;
  const yT = pageH * scale - b.y1 * scale;
  const yB = pageH * scale - b.y0 * scale;
  const w = x1 - x0;
  const h = yB - yT;
  const cx = px * scale;
  const cy = pageH * scale - py * scale;
  for (const hd of HANDLES) {
    const hx = hd.includes("w") ? x0 : hd.includes("e") ? x1 : x0 + w / 2;
    const hy = hd.includes("n") ? yT : hd.includes("s") ? yB : yT + h / 2;
    if (Math.abs(cx - hx) <= HANDLE / 2 + 3 && Math.abs(cy - hy) <= HANDLE / 2 + 3) return hd;
  }
  return null;
}

/** Draw one element onto the overlay canvas (canvas coords, top-left origin). */
function drawElement(ctx: CanvasRenderingContext2D, el: PdfEditElement, scale: number, pageH: number) {
  const top = (y: number) => pageH * scale - y * scale;
  ctx.save();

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
      ctx.strokeStyle = "rgba(30,41,59,0.9)";
      ctx.lineWidth = 1;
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
      ctx.strokeStyle = "rgba(30,41,59,0.9)";
      ctx.lineWidth = 1;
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
      ctx.strokeStyle = "rgba(30,41,59,0.9)";
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case "line": {
      ctx.strokeStyle = el.color ?? "#111827";
      ctx.lineWidth = 2 * scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(el.x * scale, top(el.y));
      ctx.lineTo((el.x2 ?? el.x) * scale, top(el.y2 ?? el.y));
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/** Draw dashed selection box + resize handles around an element. */
function drawSelection(ctx: CanvasRenderingContext2D, el: PdfEditElement, scale: number, pageH: number) {
  const b = elBBox(el);
  const x0 = b.x0 * scale;
  const x1 = b.x1 * scale;
  const yT = pageH * scale - b.y1 * scale; // top edge in canvas px
  const yB = pageH * scale - b.y0 * scale; // bottom edge in canvas px
  const w = x1 - x0;
  const h = yB - yT;

  ctx.save();
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(x0, yT, w, h);
  ctx.setLineDash([]);

  ctx.fillStyle = "#ffffff";
  for (const hd of HANDLES) {
    const hx = hd.includes("w") ? x0 : hd.includes("e") ? x1 : x0 + w / 2;
    const hy = hd.includes("n") ? yT : hd.includes("s") ? yB : yT + h / 2;
    ctx.beginPath();
    ctx.rect(hx - HANDLE / 2, hy - HANDLE / 2, HANDLE, HANDLE);
    ctx.fill();
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}