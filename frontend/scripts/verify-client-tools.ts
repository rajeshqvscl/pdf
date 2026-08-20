/**
 * Quick verification of the new client-side PDF functions.
 * Run: node scripts/verify-client-tools.ts
 * (Node 22.6+ strips types natively.)
 */
import { PDFDocument, StandardFonts } from "pdf-lib";
import {
  reversePdf,
  addBlankPages,
  setMetadata,
  reorderPdf,
  flattenPdf,
  extractText,
  signPdf,
  applyEditsToPdf,
  extractPagesToPdf,
  extractPagesToZip,
  watermarkPdf,
  cropPdf,
  type PdfEditElement,
} from "../lib/clientPdf.ts";

function fileFrom(bytes: Uint8Array, name: string): File {
  return new File([new Uint8Array(bytes)], name, { type: "application/pdf" });
}

let pass = 0;
let fail = 0;
function check(label: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(`  ✗ ${label} ${detail}`);
  }
}

async function main() {
  // build a 3-page test PDF with visible text
  const src = await PDFDocument.create();
  const font = await src.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 3; i++) {
    const page = src.addPage([400, 600]);
    page.drawText(`Page ${i} content`, { x: 60, y: 500, size: 22, font });
  }
  const original = await src.save();
  const originalFile = fileFrom(original, "original.pdf");

  // --- reverse ---
  const reversed = await reversePdf(originalFile);
  const revDoc = await PDFDocument.load(reversed);
  check("reversePdf keeps 3 pages", revDoc.getPageCount() === 3, `got ${revDoc.getPageCount()}`);

  // --- blank pages: 2 after page 1 => 5 total ---
  const blanked = await addBlankPages(originalFile, 2, 1);
  const blankDoc = await PDFDocument.load(blanked);
  check("addBlankPages(2, after 1) => 5 pages", blankDoc.getPageCount() === 5, `got ${blankDoc.getPageCount()}`);
  const endBlanked = await addBlankPages(originalFile, 1);
  const endBlankDoc = await PDFDocument.load(endBlanked);
  check("addBlankPages(1) at end => 4 pages", endBlankDoc.getPageCount() === 4, `got ${endBlankDoc.getPageCount()}`);

  // --- metadata ---
  const meta = await setMetadata(originalFile, {
    title: "My Test Doc",
    author: "Buffy",
    subject: "testing",
    keywords: "a, b",
  });
  const metaDoc = await PDFDocument.load(meta);
  check("metadata title set", metaDoc.getTitle() === "My Test Doc", `got ${metaDoc.getTitle()}`);
  check("metadata author set", metaDoc.getAuthor() === "Buffy", `got ${metaDoc.getAuthor()}`);
  const kw = (await metaDoc.getKeywords()) || "";
  check("metadata keywords set", kw.includes("a") && kw.includes("b"), `got ${JSON.stringify(kw)}`);

  // --- reorder (organize): reverse order via OrderItem list ---
  const order = [
    { file: originalFile, page: 2 },
    { file: originalFile, page: 0 },
    { file: originalFile, page: 1 },
  ];
  const reordered = await reorderPdf(originalFile, order);
  const reDoc = await PDFDocument.load(reordered);
  check("reorderPdf keeps 3 pages", reDoc.getPageCount() === 3, `got ${reDoc.getPageCount()}`);

  // --- flatten (no form -> no-op, still valid) ---
  const flattened = await flattenPdf(originalFile);
  const flDoc = await PDFDocument.load(flattened);
  check("flattenPdf no-op on plain pdf", flDoc.getPageCount() === 3, `got ${flDoc.getPageCount()}`);

  // --- extract text (pdf.js) ---
  const text = await extractText(originalFile);
  check(
    "extractText contains all page markers",
    text.includes("Page 1 content") && text.includes("Page 2 content") && text.includes("Page 3 content"),
    `got: ${JSON.stringify(text.slice(0, 80))}`,
  );

  // --- sign (name + date; drawn signature needs a canvas, browser-only) ---
  const signed = await signPdf(originalFile, {
    name: "Aarav Sharma",
    date: "13 Aug 2026",
  });
  const signDoc = await PDFDocument.load(signed);
  check("signPdf keeps all pages", signDoc.getPageCount() === 3, `got ${signDoc.getPageCount()}`);
  const signText = await extractText(fileFrom(signed, "signed.pdf"));
  check(
    "signPdf stamps name & date on last page",
    signText.includes("Aarav Sharma") && signText.includes("13 Aug 2026"),
    `got: ${JSON.stringify(signText.slice(-120))}`,
  );

  // --- edit pdf (applyEditsToPdf) ---
  const edits: PdfEditElement[] = [
    { id: "t1", type: "text", x: 60, y: 400, text: "Added by editor", sizePt: 18, color: "#dc2626" },
    { id: "r1", type: "rect", x: 60, y: 300, width: 140, height: 70, color: "#6366f1" },
    { id: "c1", type: "circle", x: 250, y: 350, radiusX: 40, radiusY: 40, color: "#22d3ee" },
    { id: "l1", type: "line", x: 60, y: 250, x2: 300, y2: 250, color: "#111827" },
  ];
  const edited = await applyEditsToPdf(originalFile, { 1: edits });
  const editDoc = await PDFDocument.load(edited);
  check("applyEditsToPdf keeps page count", editDoc.getPageCount() === 3, `got ${editDoc.getPageCount()}`);
  const editText = await extractText(fileFrom(edited, "edited.pdf"));
  check("applyEditsToPdf adds text element", editText.includes("Added by editor"), `got: ${JSON.stringify(editText.slice(0, 120))}`);

  // --- extract pages ---
  const extracted = await extractPagesToPdf(originalFile, [1, 3]);
  const exDoc = await PDFDocument.load(extracted);
  check("extractPagesToPdf keeps only pages 1 & 3", exDoc.getPageCount() === 2, `got ${exDoc.getPageCount()}`);
  const exZip = await extractPagesToZip(originalFile, [1, 3]);
  check("extractPagesToZip returns zip bytes", exZip.length > 0 && exZip[0] === 0x50, `got ${exZip.length} bytes`);

  // --- watermark: valid PDF, every page stamped, even across bands ---
  const wm = await watermarkPdf(originalFile, "CONFIDENTIAL", 0.35);
  const wmDoc = await PDFDocument.load(wm);
  check("watermarkPdf keeps all pages", wmDoc.getPageCount() === 3, `got ${wmDoc.getPageCount()}`);
  const wmText = await extractText(fileFrom(wm, "wm.pdf"));
  check(
    "watermarkPdf stamps text on multiple pages",
    wmText.includes("CONFIDENTIAL"),
    `got: ${JSON.stringify(wmText.slice(-80))}`,
  );

  // --- crop: margins (top/bottom/left/right %) shrink the page cropBox ---
  const cropped = await cropPdf(originalFile, { top: 10, bottom: 5, left: 5, right: 15 });
  const crDoc = await PDFDocument.load(cropped);
  check("cropPdf keeps all pages", crDoc.getPageCount() === 3, `got ${crDoc.getPageCount()}`);
  const cr0 = crDoc.getPage(0);
  const crBox = cr0.getCropBox();
  check(
    "cropPdf sets cropBox to selected region",
    Math.round(crBox.x) === 20 && Math.round(crBox.y) === 30 && Math.round(crBox.width) === 320 && Math.round(crBox.height) === 510,
    `got x=${crBox.x} y=${crBox.y} w=${crBox.width} h=${crBox.height} (expect 20,30,320,510)`,
  );
  const crText = await extractText(fileFrom(cropped, "cropped.pdf"));
  check("cropPdf keeps page text", crText.includes("Page 1 content"), `got: ${JSON.stringify(crText.slice(0, 80))}`);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("Script error:", e);
  process.exit(1);
});
