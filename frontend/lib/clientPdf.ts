import { PDFDocument, degrees, rgb, StandardFonts } from "pdf-lib";
import JSZip from "jszip";

// ---------------------------------------------------------------------------
// pdf.js setup (used for preview + PDF -> images)
// ---------------------------------------------------------------------------
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

if (typeof window !== "undefined") {
  // worker is copied to /public at install time (see postinstall in package.json)
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
}

export async function loadPdfDoc(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  return task.promise;
}

export async function renderPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale = 1.6,
) {
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext("2d")!;
  await page.render({ canvasContext: ctx, viewport }).promise;
}

export async function pageCountOf(data: ArrayBuffer): Promise<number> {
  const doc = await loadPdfDoc(data);
  return doc.numPages;
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------
export async function mergePdfs(files: File[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const f of files) {
    const src = await PDFDocument.load(await f.arrayBuffer(), {
      ignoreEncryption: true,
    });
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return out.save();
}

export interface OrderedPage {
  file: File;
  /** 0-based page index within the file */
  page: number;
}

/**
 * Merge PDFs in the exact flat page order given (pages from different files can
 * be interleaved). Used by the merge reorder UI. Consecutive pages from the
 * same file are copied together for efficiency.
 */
export async function mergePdfsOrdered(order: OrderedPage[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const docs = new Map<File, PDFDocument>();
  let i = 0;
  while (i < order.length) {
    const { file, page } = order[i];
    let src = docs.get(file);
    if (!src) {
      src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
      docs.set(file, src);
    }
    // extend the run while the next page is the consecutive page of the same file
    let j = i + 1;
    while (j < order.length && order[j].file === file && order[j].page === order[j - 1].page + 1) {
      j++;
    }
    const indices: number[] = [];
    for (let k = i; k < j; k++) indices.push(order[k].page);
    const pages = await out.copyPages(src, indices);
    pages.forEach((p) => out.addPage(p));
    i = j;
  }
  return out.save();
}

export interface SplitResult {
  parts: { name: string; bytes: Uint8Array }[];
}

export async function splitPdf(file: File, ranges?: string): Promise<SplitResult> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const total = src.getPageCount();
  let groups: number[][] = [];
  if (ranges && ranges.trim()) {
    groups = ranges
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        if (part.includes("-")) {
          const [a, b] = part.split("-").map((n) => parseInt(n, 10));
          const start = Math.max(1, a || 1);
          const end = Math.min(total, b || total);
          return Array.from({ length: end - start + 1 }, (_, i) => start + i);
        }
        const n = parseInt(part, 10);
        return Number.isFinite(n) ? [n] : [];
      })
      .filter((g) => g.length);
  } else {
    groups = Array.from({ length: total }, (_, i) => [i + 1]);
  }

  const parts: SplitResult["parts"] = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const doc = await PDFDocument.create();
    const pages = await doc.copyPages(
      src,
      groups[gi].map((n) => n - 1).filter((n) => n >= 0 && n < total),
    );
    pages.forEach((p) => doc.addPage(p));
    parts.push({ name: `part-${gi + 1}.pdf`, bytes: await doc.save() });
  }
  return { parts };
}

export async function rotatePdf(file: File, deg: number): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const angle = [90, 180, 270].includes(deg) ? deg : 90;
  doc.getPages().forEach((p) => p.setRotation(degrees((p.getRotation().angle + angle) % 360)));
  return doc.save();
}

export async function watermarkPdf(
  file: File,
  text: string,
  opacity = 0.2,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  for (const page of pages) {
    const { width, height } = page.getSize();
    const fontSize = Math.max(20, Math.min(60, Math.min(width, height) / 14));
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    // Full-page diagonal watermark: staggered tiles, rotated ~35°, covering
    // every corner of the page (offscreen starts so no gaps).
    const cellW = textWidth + 80;
    const cellH = cellW * 0.62;
    const rot = degrees(-35);
    for (let gy = -1; gy * cellH < height + cellH; gy++) {
      for (let gx = -1; gx * cellW < width + cellW; gx++) {
        const x = gx * cellW + ((gy % 2) * cellW) / 2 - cellW / 2;
        const y = gy * cellH + cellH / 2;
        page.drawText(text, {
          x,
          y,
          size: fontSize,
          font,
          opacity,
          rotate: rot,
          color: rgb(0.4, 0.4, 0.5),
        });
      }
    }
  }
  return doc.save();
}

export async function imagesToPdf(
  files: File[],
  order?: { fileId: string; page: number }[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  // If an explicit order is given, reorder files; otherwise use natural order
  let ordered: File[];
  if (order && order.length > 0) {
    // Build a map from fileId to file — StudioFile.id is the generated id (f{timestamp}-{uid})
    // For images-to-pdf, each image is one "page", so we map fileId -> File
    const fileMap = new Map<string, File>();
    for (const f of files) fileMap.set(f.name, f);
    // Try to match by name since PageReorder uses StudioFile.id which may not match
    ordered = order.map((o) => {
      for (const f of files) {
        if (f.name === o.fileId) return f;
      }
      return files[0]; // fallback
    });
  } else {
    ordered = files;
  }
  for (const f of ordered) {
    const bytes = await f.arrayBuffer();
    const mime = f.type;
    let img;
    if (mime === "image/png") {
      img = await doc.embedPng(bytes);
    } else if (mime === "image/webp") {
      // pdf-lib doesn't natively support WebP — convert via canvas
      const bmp = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
      const cvs = document.createElement("canvas");
      cvs.width = bmp.width;
      cvs.height = bmp.height;
      cvs.getContext("2d")!.drawImage(bmp, 0, 0);
      const dataUrl = cvs.toDataURL("image/png");
      const base64 = dataUrl.split(",")[1];
      const pngBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      img = await doc.embedPng(pngBytes.buffer);
    } else {
      img = await doc.embedJpg(bytes);
    }
    const page = doc.addPage([img.width, img.height]);
    page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }
  return doc.save();
}

export async function removePages(file: File, pagesToRemove: string): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const total = src.getPageCount();
  // parse "2,5-8" style input into a set of 1-based page numbers
  const remove = new Set<number>();
  for (const part of pagesToRemove.split(",")) {
    const p = part.trim();
    if (!p) continue;
    if (p.includes("-")) {
      const [a, b] = p.split("-").map((n) => parseInt(n, 10));
      const start = Math.max(1, a || 1);
      const end = Math.min(total, b || total);
      for (let i = start; i <= end; i++) remove.add(i);
    } else {
      const n = parseInt(p, 10);
      if (Number.isFinite(n) && n >= 1) remove.add(n);
    }
  }
  if (remove.size === 0) throw new Error("Enter at least one page to remove, e.g. 2, 5-8.");
  if (remove.size >= total) throw new Error("You're trying to remove every page — the result would be empty.");

  const out = await PDFDocument.create();
  const keep = Array.from({ length: total }, (_, i) => i).filter((i) => !remove.has(i + 1));
  const pages = await out.copyPages(src, keep);
  pages.forEach((p) => out.addPage(p));
  return out.save();
}

export async function cropPdf(
  file: File,
  margins: { top: number; bottom: number; left: number; right: number },
): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const pages = src.getPages();
  for (const page of pages) {
    const { width, height } = page.getSize();
    // margins are percentages of the page dimensions
    const top = (margins.top / 100) * height;
    const bottom = (margins.bottom / 100) * height;
    const left = (margins.left / 100) * width;
    const right = (margins.right / 100) * width;
    if (left + right >= width || top + bottom >= height) {
      throw new Error("Crop margins cover the whole page — reduce them.");
    }
    page.setCropBox(left, bottom, width - left - right, height - top - bottom);
  }
  return src.save();
}

export async function pdfToImages(file: File): Promise<JSZip> {
  const zip = new JSZip();
  const doc = await loadPdfDoc(await file.arrayBuffer());
  const canvas = document.createElement("canvas");
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    await renderPage(page, canvas, 1.5);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (blob) zip.file(`page-${String(i).padStart(3, "0")}.png`, blob);
  }
  await doc.destroy();
  return zip;
}

export async function zipBytes(zip: JSZip): Promise<Uint8Array> {
  return zip.generateAsync({ type: "uint8array" });
}

// ---------------------------------------------------------------------------
// New tools: extract text, organize, flatten, reverse, blank pages, mirror,
// metadata, SVG -> PDF, sign
// ---------------------------------------------------------------------------

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Extract all text from a PDF using pdf.js, preserving rough line breaks. */
export async function extractText(file: File): Promise<string> {
  const doc = await loadPdfDoc(await file.arrayBuffer());
  const chunks: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let line = "";
    for (const raw of content.items as { str?: string; transform?: number[] }[]) {
      if (typeof raw.str !== "string") continue;
      const y = raw.transform?.[5] ?? 0;
      if (lastY !== null && Math.abs(y - lastY) > 2.5) {
        chunks.push(line.trim());
        line = "";
      } else if (line) {
        line += " ";
      }
      line += raw.str;
      lastY = y;
    }
    chunks.push(line.trim());
    chunks.push("");
  }
  await doc.destroy();
  return chunks.filter((c) => c.length > 0).join("\n") + "\n";
}

/** Reorder/remove pages of a single PDF using the same flat page order as merge. */
export async function reorderPdf(file: File, order: OrderedPage[]): Promise<Uint8Array> {
  return mergePdfsOrdered(order.map((o) => ({ file, page: o.page })));
}

/** Make form fields (and their annotations) static & non-editable. */
export async function flattenPdf(file: File): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  try {
    src.getForm().flatten();
  } catch {
    /* no AcroForm or unsupported — nothing to flatten */
  }
  return src.save();
}

/** Reverse the page order of a PDF. */
export async function reversePdf(file: File): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, src.getPageIndices().reverse());
  pages.forEach((p) => out.addPage(p));
  return out.save();
}

/**
 * Insert blank pages. `count` blank pages are added after the 1-based
 * `afterPage` (defaults to the end of the document), sized like that page.
 */
export async function addBlankPages(
  file: File,
  count: number,
  afterPage?: number,
): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const total = src.getPageCount();
  const n = Math.max(1, Math.min(50, Math.floor(count) || 1));
  const at = afterPage && afterPage >= 1 && afterPage <= total ? Math.floor(afterPage) : total;

  const out = await PDFDocument.create();
  for (let i = 0; i < total; i++) {
    const [page] = await out.copyPages(src, [i]);
    out.addPage(page);
    if (i === at - 1) {
      const { width, height } = page.getSize();
      for (let k = 0; k < n; k++) out.addPage([width, height]);
    }
  }
  return out.save();
}

/** Flip every page horizontally or vertically (rasterizes pages to PNG). */
export async function mirrorPdf(
  file: File,
  axis: "horizontal" | "vertical",
): Promise<Uint8Array> {
  const doc = await loadPdfDoc(await file.arrayBuffer());
  const out = await PDFDocument.create();
  const canvas = document.createElement("canvas");
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 2 });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(
      axis === "horizontal" ? -1 : 1,
      0,
      0,
      axis === "vertical" ? -1 : 1,
      axis === "horizontal" ? canvas.width : 0,
      axis === "vertical" ? canvas.height : 0,
    );
    await page.render({ canvasContext: ctx, viewport }).promise;
    const png = base64ToUint8(canvas.toDataURL("image/png").split(",")[1]);
    const img = await out.embedPng(png);
    const outPage = out.addPage([img.width, img.height]);
    outPage.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }
  await doc.destroy();
  return out.save();
}

/** Set document metadata (title / author / subject / keywords). */
export async function setMetadata(
  file: File,
  meta: { title?: string; author?: string; subject?: string; keywords?: string },
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  if (meta.title) doc.setTitle(meta.title);
  if (meta.author) doc.setAuthor(meta.author);
  if (meta.subject) doc.setSubject(meta.subject);
  if (meta.keywords)
    doc.setKeywords(meta.keywords.split(",").map((k) => k.trim()).filter(Boolean));
  return doc.save();
}

/** Rasterize an SVG file and embed it as a one-page PDF sized to the graphic. */
export async function svgToPdf(file: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Could not read this SVG file."));
    img.src = url;
  });
  URL.revokeObjectURL(url);
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const png = base64ToUint8(canvas.toDataURL("image/png").split(",")[1]);
  const out = await PDFDocument.create();
  const pngImg = await out.embedPng(png);
  const page = out.addPage([pngImg.width, pngImg.height]);
  page.drawImage(pngImg, { x: 0, y: 0, width: pngImg.width, height: pngImg.height });
  return out.save();
}

export interface SignConfig {
  /** signature drawn by the user (PNG bytes), placed bottom-right */
  signaturePng?: Uint8Array;
  /** printed name, e.g. "Aarav Sharma" */
  name?: string;
  /** date string, e.g. "13 Aug 2026" */
  date?: string;
  /** 1-based page to sign (defaults to the last page) */
  page?: number;
}

/** Add a drawn signature, printed name and date to a page of the PDF. */
export async function signPdf(file: File, cfg: SignConfig): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const pages = doc.getPages();
  const idx = Math.min(Math.max((cfg.page ?? pages.length) - 1, 0), pages.length - 1);
  const page = pages[idx];
  const { width } = page.getSize();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontSize = 11;

  let sigH = 0;
  let sigW = 0;
  if (cfg.signaturePng && cfg.signaturePng.length > 0) {
    const img = await doc.embedPng(cfg.signaturePng);
    const maxW = width * 0.32;
    const scale = Math.min(1, maxW / img.width);
    sigW = img.width * scale;
    sigH = img.height * scale;
    const x = width - sigW - 56;
    const y = 56;
    page.drawImage(img, { x, y, width: sigW, height: sigH });
  }

  const textY = 56 + sigH + 14;
  page.drawText(cfg.name?.trim() ? cfg.name.trim() : "", {
    x: width - 56 - font.widthOfTextAtSize(cfg.name?.trim() || "", fontSize),
    y: textY,
    size: fontSize,
    font,
    color: rgb(0.15, 0.2, 0.3),
  });
  if (cfg.date) {
    page.drawText(cfg.date, {
      x: width - 56 - font.widthOfTextAtSize(cfg.date, fontSize),
      y: textY - 16,
      size: fontSize,
      font,
      color: rgb(0.35, 0.4, 0.5),
    });
  }
  // signature guide line
  page.drawLine({
    start: { x: width - sigW - 64, y: 48 },
    end: { x: width - 48, y: 48 },
    thickness: 0.7,
    color: rgb(0.55, 0.6, 0.7),
  });
  return doc.save();
}

// ---------------------------------------------------------------------------
// Edit PDF (full editor)
// ---------------------------------------------------------------------------

/**
 * One element added by the Edit PDF editor. All coordinates are in PDF points
 * with the origin at the bottom-left of the page (pdf-lib's native space).
 */
export interface PdfEditElement {
  id: string;
  type: "text" | "image" | "rect" | "circle" | "line";
  /** position: for line it's the start point; for circle the center */
  x: number;
  y: number;
  /** line end point */
  x2?: number;
  y2?: number;
  width?: number;
  height?: number;
  radiusX?: number;
  radiusY?: number;
  text?: string;
  /** font size in PDF points */
  sizePt?: number;
  /** hex color, e.g. "#6366f1" */
  color?: string;
  /** image as data URL (png/jpeg) */
  imageDataUrl?: string;
}

function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return rgb(0.12, 0.16, 0.24);
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/**
 * Apply editor elements to the original PDF and return the edited bytes.
 * `pages` maps 1-based page numbers to the elements placed on that page.
 */
export async function applyEditsToPdf(
  file: File,
  pages: Record<number, PdfEditElement[]>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const [pageKey, els] of Object.entries(pages)) {
    const idx = parseInt(pageKey, 10) - 1;
    if (idx < 0 || idx >= doc.getPageCount()) continue;
    const page = doc.getPage(idx);
    for (const el of els) {
      try {
        switch (el.type) {
          case "text":
            if (el.text?.trim()) {
              page.drawText(el.text, {
                x: el.x,
                y: el.y,
                size: el.sizePt ?? 16,
                font,
                color: hexToRgb(el.color ?? "#111827"),
              });
            }
            break;
          case "image": {
            const m = /^data:image\/(png|jpe?g);base64,(.+)$/.exec(el.imageDataUrl ?? "");
            if (!m) break;
            const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
            const img = m[1] === "png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
            page.drawImage(img, {
              x: el.x,
              y: el.y,
              width: el.width ?? img.width,
              height: el.height ?? img.height,
            });
            break;
          }
          case "rect":
            page.drawRectangle({
              x: el.x,
              y: el.y,
              width: el.width ?? 120,
              height: el.height ?? 80,
              color: hexToRgb(el.color ?? "#6366f1"),
              borderColor: hexToRgb("#1e293b"),
              borderWidth: 1.2,
            });
            break;
          case "circle":
            page.drawEllipse({
              x: el.x,
              y: el.y,
              xScale: el.radiusX ?? 55,
              yScale: el.radiusY ?? 55,
              color: hexToRgb(el.color ?? "#22d3ee"),
              borderColor: hexToRgb("#1e293b"),
              borderWidth: 1.2,
            });
            break;
          case "line":
            page.drawLine({
              start: { x: el.x, y: el.y },
              end: { x: el.x2 ?? el.x + 200, y: el.y2 ?? el.y },
              thickness: 2,
              color: hexToRgb(el.color ?? "#111827"),
            });
            break;
        }
      } catch {
        /* skip a broken element, never fail the whole export */
      }
    }
  }
  return doc.save();
}

// ---------------------------------------------------------------------------
// Extract pages (thumbnail picker)
// ---------------------------------------------------------------------------

/** Build a single PDF from the given 1-based page numbers of `file`. */
export async function extractPagesToPdf(
  file: File,
  pages: number[],
): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const out = await PDFDocument.create();
  const indices = pages
    .map((p) => p - 1)
    .filter((i) => i >= 0 && i < src.getPageCount());
  const copied = await out.copyPages(src, indices);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

/** Build a ZIP of one PDF per selected page. */
export async function extractPagesToZip(
  file: File,
  pages: number[],
): Promise<Uint8Array> {
  const src = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
  });
  const zip = new JSZip();
  for (const p of pages) {
    const idx = p - 1;
    if (idx < 0 || idx >= src.getPageCount()) continue;
    const doc = await PDFDocument.create();
    const [page] = await doc.copyPages(src, [idx]);
    doc.addPage(page);
    zip.file(`page-${String(p).padStart(3, "0")}.pdf`, await doc.save());
  }
  return zipBytes(zip);
}
