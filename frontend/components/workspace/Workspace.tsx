"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Loader2,
  Download,
  Cpu,
  Globe,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from "lucide-react";
import { toolById } from "@/lib/tools";
import ToolsDropdown from "@/components/landing/ToolsDropdown";
import type { ToolId } from "@/lib/types";
import UploadZone, { type StudioFile } from "./UploadZone";
import PreviewPane from "./PreviewPane";
import AiPanel from "./AiPanel";
import PageReorder, { type OrderItem } from "./PageReorder";
import ToolInfoSection from "./ToolInfoSection";
import {
  api,
  ApiError,
  blobFromBytes,
  downloadBlob,
  outputName,
  type PdfaReport,
  type ToolReport,
} from "@/lib/api";
import {
  mergePdfs,
  mergePdfsOrdered,
  splitPdf,
  rotatePdf,
  watermarkPdf,
  imagesToPdf,
  pdfToImages,
  removePages,
  cropPdf,
  zipBytes,
  extractText,
  reorderPdf,
  flattenPdf,
  reversePdf,
  addBlankPages,
  mirrorPdf,
  setMetadata,
  svgToPdf,
  signPdf,
  type OrderedPage,
} from "@/lib/clientPdf";
import SignaturePad from "./SignaturePad";
import EditPdfEditor from "./EditPdfEditor";
import ExtractPages from "./ExtractPages";
import ScanToPdf from "./ScanToPdf";
import FormsFiller from "./FormsFiller";
import ReadAloudPanel from "./ReadAloudPanel";

// sidebar AI tools -> right-panel tab
const AI_TAB_BY_TOOL: Record<string, "detect" | "summary" | "extract" | "chat"> = {
  "ai-detect": "detect",
  "ai-summarize": "summary",
  "ai-extract": "extract",
  "ai-chat": "chat",
};

interface RunState {
  status: "idle" | "running" | "done" | "error";
  message?: string;
}

let uid = 0;
const nextId = () => `f${Date.now()}-${uid++}`;

export default function Workspace({ initialToolId = "merge" }: { initialToolId?: ToolId }) {
  const [toolId, setToolId] = useState<ToolId>(initialToolId);
  const [files, setFiles] = useState<StudioFile[]>([]);
  const [run, setRun] = useState<RunState>({ status: "idle" });
  const [params, setParams] = useState<Record<string, string>>({});
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [ocrMode, setOcrMode] = useState<string>("");
  const [extractedText, setExtractedText] = useState<string | null>(null);
  const [signaturePng, setSignaturePng] = useState<Uint8Array | null>(null);
  // per-page merge order set by the reorder UI (null = natural file order)
  const [mergeOrder, setMergeOrder] = useState<OrderItem[] | null>(null);
  const [pdfaReport, setPdfaReport] = useState<PdfaReport | null>(null);
  const [toolReport, setToolReport] = useState<{
    title: string;
    badge: string;
    rows: { label: string; value: string; tone?: "ok" | "warn" }[];
    warnings: string[];
  } | null>(null);

  const tool = toolById(toolId);

  // when navigating between tool pages the component stays mounted — reset state to match the new URL
  useEffect(() => {
    setToolId(initialToolId);
    setFiles([]);
    setRun({ status: "idle" });
    setParams({});
    setOcrText(null);
    setOcrMode("");
    setExtractedText(null);
    setSignaturePng(null);
    setMergeOrder(null);
    setPdfaReport(null);
    setToolReport(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialToolId]);
  const activeFile: File | null = useMemo(
    () => (files.length > 0 ? files[0].file : null),
    [files],
  );
  // OCR runs through the normal Run button; the 4 AI tools run from the AI panel
  const aiTool = tool.group === "ai" && tool.id !== "ocr";
  const aiTab = aiTool ? AI_TAB_BY_TOOL[toolId] : undefined;
  const [backendUp, setBackendUp] = useState<boolean | null>(null);

  useEffect(() => {
    api
      .health()
      .then((h) => setBackendUp(h.status === "ok"))
      .catch(() => setBackendUp(false));
  }, []);

  const acceptMap: Record<string, string> = {
    pdf: ".pdf,application/pdf",
    image: "image/*",
    docx: ".docx,.doc",
    xlsx: ".xlsx,.xls",
    pptx: ".pptx,.ppt",
    svg: ".svg,image/svg+xml",
  };
  const accept = tool.accepts.map((a) => acceptMap[a]).join(",");

  const addFiles = (incoming: File[]) => {
    const allowed = tool.accepts;
    const ok = incoming.filter((f) => {
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      if (allowed.includes("pdf") && ext === "pdf") return true;
      if (allowed.includes("image") && f.type.startsWith("image/")) return true;
      if (allowed.includes("docx") && ["docx", "doc"].includes(ext)) return true;
      if (allowed.includes("xlsx") && ["xlsx", "xls"].includes(ext)) return true;
      if (allowed.includes("pptx") && ["pptx", "ppt"].includes(ext)) return true;
      if (allowed.includes("svg") && ext === "svg") return true;
      return false;
    });
    setFiles((prev) => (tool.multipleFiles ? [...prev, ...ok.map((f) => ({ id: nextId(), file: f }))] : ok.map((f) => ({ id: nextId(), file: f }))));
    setRun({ status: "idle" });
    setOcrText(null);
    setOcrMode("");
    setExtractedText(null);
    setSignaturePng(null);
    setMergeOrder(null);
    setPdfaReport(null);
    setToolReport(null);
  };

  const execute = async () => {
    // HTML → PDF takes a URL instead of a file
    if (toolId === "html-to-pdf") {
      const url = (params.url ?? "").trim();
      if (!/^https?:\/\//i.test(url)) {
        setRun({ status: "error", message: "Enter a valid URL starting with http:// or https://" });
        return;
      }
      setRun({ status: "running" });
      try {
        const blob = await api.convert("html-to-pdf", [], { url });
        downloadBlob(blob, "webpage.pdf");
        setRun({ status: "done", message: "Done! Download started." });
      } catch (e) {
        setRun({
          status: "error",
          message: e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Failed to convert the page.",
        });
      }
      return;
    }
    if (files.length === 0) {
      setRun({ status: "error", message: "Add at least one file first." });
      return;
    }
    setRun({ status: "running" });
    try {
      if (tool.clientSide) {
        await runClient();
      } else {
        await runServer();
      }
    } catch (e) {
      setRun({
        status: "error",
        message: e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Failed to process the file.",
      });
    }
  };

  const runClient = async () => {
    const f = files.map((s) => s.file);
    const name = f[0].name;
    switch (toolId) {
      case "merge": {
        if (mergeOrder && mergeOrder.length === 0) {
          throw new Error("Every page was removed — add pages back or hit Reset.");
        }
        const bytes = mergeOrder
          ? await mergePdfsOrdered(
              (() => {
                const byId = new Map(files.map((x) => [x.id, x]));
                return mergeOrder
                  .map((o) => {
                    const sf = byId.get(o.fileId);
                    return sf ? { file: sf.file, page: o.page } : null;
                  })
                  .filter((x): x is OrderedPage => x !== null);
              })(),
            )
          : await mergePdfs(f);
        downloadBlob(blobFromBytes(bytes, "application/pdf"), "merged.pdf");
        break;
      }
      case "split": {
        const { parts } = await splitPdf(f[0], params.ranges);
        if (parts.length === 1) {
          downloadBlob(blobFromBytes(parts[0].bytes, "application/pdf"), parts[0].name);
        } else {
          const { default: JSZip } = await import("jszip");
          const zip = new JSZip();
          parts.forEach((p) => zip.file(p.name, p.bytes));
          downloadBlob(blobFromBytes(await zipBytes(zip), "application/zip"), "split-pages.zip");
        }
        break;
      }
      case "rotate": {
        const bytes = await rotatePdf(f[0], parseInt(params.degrees || "90", 10));
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "watermark": {
        const bytes = await watermarkPdf(f[0], params.text || "CONFIDENTIAL", parseFloat(params.opacity || "0.2"));
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "images-to-pdf": {
        const bytes = await imagesToPdf(f);
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "pdf-to-images": {
        const zip = await pdfToImages(f[0]);
        downloadBlob(blobFromBytes(await zipBytes(zip), "application/zip"), outputName(toolId, name));
        break;
      }
      case "remove-pages": {
        const bytes = await removePages(f[0], params.pages ?? "");
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "crop": {
        const bytes = await cropPdf(f[0], {
          top: parseFloat(params.top ?? "0"),
          bottom: parseFloat(params.bottom ?? "0"),
          left: parseFloat(params.left ?? "0"),
          right: parseFloat(params.right ?? "0"),
        });
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "extract-text": {
        const text = await extractText(f[0]);
        setExtractedText(text);
        downloadBlob(
          new Blob([text], { type: "text/plain;charset=utf-8" }),
          outputName(toolId, name),
        );
        break;
      }
      case "organize": {
        if (mergeOrder && mergeOrder.length === 0) {
          throw new Error("Every page was removed — add pages back or hit Reset.");
        }
        if (mergeOrder && mergeOrder.length > 0) {
          const order: OrderedPage[] = mergeOrder
            .map((o) => {
              const sf = files.find((x) => x.id === o.fileId);
              return sf ? { file: sf.file, page: o.page } : null;
            })
            .filter((x): x is OrderedPage => x !== null);
          const bytes = await reorderPdf(f[0], order);
          downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        } else {
          downloadBlob(blobFromBytes(await mergePdfs([f[0]]), "application/pdf"), outputName(toolId, name));
        }
        break;
      }
      case "flatten": {
        downloadBlob(blobFromBytes(await flattenPdf(f[0]), "application/pdf"), outputName(toolId, name));
        break;
      }
      case "reverse-pages": {
        downloadBlob(blobFromBytes(await reversePdf(f[0]), "application/pdf"), outputName(toolId, name));
        break;
      }
      case "add-blank-pages": {
        const count = parseInt(params.count ?? "1", 10);
        const after = params.after?.trim() ? parseInt(params.after, 10) : undefined;
        const bytes = await addBlankPages(f[0], count, after);
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "mirror": {
        const bytes = await mirrorPdf(f[0], params.axis === "vertical" ? "vertical" : "horizontal");
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "metadata": {
        const bytes = await setMetadata(f[0], {
          title: params.title,
          author: params.author,
          subject: params.subject,
          keywords: params.keywords,
        });
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      case "svg-to-pdf": {
        downloadBlob(blobFromBytes(await svgToPdf(f[0]), "application/pdf"), outputName(toolId, name));
        break;
      }
      case "sign": {
        if (!signaturePng && !(params.name ?? "").trim()) {
          throw new Error("Draw a signature or enter your name first.");
        }
        const bytes = await signPdf(f[0], {
          signaturePng: signaturePng ?? undefined,
          name: params.name,
          date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
        });
        downloadBlob(blobFromBytes(bytes, "application/pdf"), outputName(toolId, name));
        break;
      }
      default:
        throw new Error("Unknown client tool");
    }
    setRun({ status: "done", message: "Processed in your browser — nothing was uploaded." });
  };

  const runServer = async () => {
    const f = files.map((s) => s.file);
    if (toolId === "ocr") {
      const res = await api.ai.ocr(f[0]);
      setOcrText(res.text);
      setOcrMode(res.mode);
      setRun({ status: "done", message: "OCR complete — extracted text is shown below." });
      return;
    }
    if (toolId === "pdf-to-pdfa") {
      const { blob, report } = await api.pdfa(f[0], params.level || "1b");
      setPdfaReport(report);
      downloadBlob(blob, outputName(toolId, f[0].name));
      setRun({ status: "done", message: "Done! PDF/A download started." });
      return;
    }
    if (toolId === "compare") {
      if (f.length < 2) throw new Error("Upload two PDFs to compare.");
      const { blob, report } = await api.compare(f[0], f[1]);
      if (report) {
        const changed = (report.changed_pages ?? []) as number[];
        setToolReport({
          title: "Comparison report",
          badge: `${report.a_pages} vs ${report.b_pages} pages`,
          rows: [
            {
              label: "Identical pages",
              value: ((report.identical_pages ?? []) as number[]).join(", ") || "—",
            },
            {
              label: "Changed pages",
              value: changed.join(", ") || "—",
              tone: changed.length ? "warn" : "ok",
            },
            {
              label: "Only in first file",
              value: ((report.only_in_a ?? []) as number[]).join(", ") || "—",
              tone: ((report.only_in_a ?? []) as number[]).length ? "warn" : "ok",
            },
            {
              label: "Only in second file",
              value: ((report.only_in_b ?? []) as number[]).join(", ") || "—",
              tone: ((report.only_in_b ?? []) as number[]).length ? "warn" : "ok",
            },
            { label: "Average difference", value: `${report.average_difference}%` },
          ],
          warnings: [],
        });
      }
      downloadBlob(blob, "comparison.pdf");
      setRun({ status: "done", message: "Done! Comparison PDF downloaded." });
      return;
    }
    if (toolId === "translate") {
      const { blob, report } = await api.translate(f[0], params.lang || "hi");
      if (report) {
        setToolReport({
          title: "Translation report",
          badge: String(report.lang_name ?? ""),
          rows: [
            { label: "Lines translated", value: String(report.lines_translated ?? 0) },
            { label: "Pages", value: String(report.pages ?? 0) },
            { label: "Text font", value: String(report.font ?? "—") },
          ],
          warnings: (report.warnings ?? []) as string[],
        });
      }
      downloadBlob(blob, outputName(toolId, f[0].name));
      setRun({ status: "done", message: "Done! Translated PDF downloaded." });
      return;
    }
    if (toolId === "ocr-searchable") {
      const { blob, report } = await api.ocrSearchable(f[0]);
      if (report) {
        const modes = (report.modes ?? {}) as Record<string, number>;
        setToolReport({
          title: "Searchable OCR report",
          badge: `${report.pages ?? 0} pages processed`,
          rows: [
            {
              label: "Pages processed",
              value: String(report.pages ?? 0),
              tone: (report.pages ?? 0) > 0 ? "ok" : "warn",
            },
            {
              label: "Engines used",
              value: Object.entries(modes).map(([m, c]) => `${m} (${c})`).join(", ") || "—",
            },
          ],
          warnings: (report.warnings ?? []) as string[],
        });
      }
      downloadBlob(blob, outputName(toolId, f[0].name));
      setRun({ status: "done", message: "Done! Searchable PDF downloaded." });
      return;
    }
    if (toolId === "remove-blank-pages") {
      const { blob, report } = await api.removeBlankPages(f[0]);
      if (report) {
        const removed = (report.removed_pages ?? []) as number[];
        setToolReport({
          title: "Blank pages report",
          badge: `${removed.length} removed`,
          rows: [
            {
              label: "Removed pages",
              value: removed.join(", ") || "none",
              tone: removed.length ? "warn" : "ok",
            },
            { label: "Pages kept", value: String(report.kept_pages ?? 0) },
            { label: "Total input pages", value: String(report.total_pages ?? 0) },
          ],
          warnings: [],
        });
      }
      downloadBlob(blob, outputName(toolId, f[0].name));
      setRun({ status: "done", message: "Done! Cleaned PDF downloaded." });
      return;
    }
    const extra: Record<string, string> = {};
    if (toolId === "compress") extra.quality = params.quality || "60";
    if (toolId === "page-numbers") extra.text = params.text || "";
    if (toolId === "protect" || toolId === "unlock") extra.password = params.password || "";
    if (toolId === "redact") extra.words = params.words || "";
    const blob = await api.convert(toolId, f, extra);
    downloadBlob(blob, outputName(toolId, f[0].name));
    setRun({ status: "done", message: "Done! Download started." });
  };

  return (
    <div className="bg-mesh relative flex h-screen flex-col overflow-hidden">
      {/* ambient glows */}
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden>
        <div className="absolute -top-40 left-1/4 h-[480px] w-[480px] rounded-full bg-indigo-500/15 blur-[120px]" />
        <div className="absolute -bottom-40 right-1/4 h-[420px] w-[420px] rounded-full bg-cyan-400/10 blur-[120px]" />
        <div className="absolute top-1/3 right-0 h-[300px] w-[300px] rounded-full bg-violet-500/10 blur-[100px]" />
      </div>

      {/* top bar */}
      <header className="relative z-50 flex h-14 shrink-0 items-center justify-between border-b border-white/5 bg-[#070b14]/60 px-3 backdrop-blur-xl sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Back to home"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 text-xs font-black text-white">
            D
          </div>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-sm font-semibold text-white">AI Document Studio</p>
            <p className="truncate text-[10px] text-slate-500">Upload anything · AI does the rest</p>
          </div>
        </div>

        <div className="hidden md:block">
          <ToolsDropdown activeToolId={toolId} />
        </div>

        {backendUp === null ? null : (
          <span
            className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium sm:flex ${
              backendUp
                ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
                : "border-rose-400/25 bg-rose-500/10 text-rose-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${backendUp ? "animate-pulse bg-emerald-400" : "bg-rose-400"}`}
            />
            {backendUp ? "Server connected" : "Server offline"}
          </span>
        )}
      </header>

      <div className="relative z-10 flex flex-1 overflow-hidden">
        {/* main column */}
        <main className="flex flex-1 flex-col overflow-y-auto p-4 sm:p-6">
          <div className="animate-fade-up mx-auto w-full max-w-3xl">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-white">{tool.name}</h1>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{tool.description}</p>
              </div>
              <span
                className={`mt-1 flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium ${
                  tool.clientSide
                    ? "border border-cyan-400/25 bg-cyan-400/10 text-cyan-300"
                    : "border border-slate-500/25 bg-slate-500/10 text-slate-400"
                }`}
              >
                {tool.clientSide ? <Cpu className="h-3 w-3" /> : <Globe className="h-3 w-3" />}
                {tool.clientSide ? "In your browser" : "On the server"}
              </span>
            </div>

            {toolId === "scan" ? (
              <ScanToPdf />
            ) : toolId === "html-to-pdf" ? (
              <div className="glass rounded-2xl p-5">
                <label htmlFor="url" className="mb-1.5 block text-xs font-medium text-slate-400">
                  Page URL
                </label>
                <div className="flex gap-2">
                  <input
                    id="url"
                    type="text"
                    value={params.url ?? ""}
                    onChange={(e) => setParams((p) => ({ ...p, url: e.target.value }))}
                    placeholder="https://example.com/article"
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                  />
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  Paste any public webpage URL — the server fetches the page and renders it to PDF.
                  Pages that need JavaScript or logins may not render fully.
                </p>
              </div>
            ) : (
              <UploadZone
                files={files}
                onAdd={addFiles}
                onRemove={(id) => {
                  setFiles((prev) => prev.filter((f) => f.id !== id));
                  setRun({ status: "idle" });
                  setOcrText(null);
                  setOcrMode("");    setExtractedText(null);
    setSignaturePng(null);
    setMergeOrder(null);
    setPdfaReport(null);
    setToolReport(null);
  }}
                accept={accept}
                multiple={!!tool.multipleFiles}
                clientSide={tool.clientSide}
              />
            )}

            {/* merge + organize page reorder */}
            {(toolId === "merge" || toolId === "organize") && files.length > 0 && (
              <PageReorder files={files} onChange={setMergeOrder} />
            )}

            {/* tool config */}
            <div className="mt-4 space-y-3">
              {toolId === "split" && (
                <ParamRow label="Page ranges (optional)">
                  <input
                    value={params.ranges ?? ""}
                    onChange={(e) => setParams((p) => ({ ...p, ranges: e.target.value }))}
                    placeholder='e.g. 1-3, 5, 8-10 — blank = every page'
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                  />
                </ParamRow>
              )}
              {toolId === "compress" && (
                <ParamRow label={`Quality: ${params.quality ?? "60"}%`}>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={params.quality ?? "60"}
                    onChange={(e) => setParams((p) => ({ ...p, quality: e.target.value }))}
                    className="w-full accent-indigo-500"
                  />
                </ParamRow>
              )}
              {toolId === "rotate" && (
                <ParamRow label="Rotation">
                  <div className="flex gap-2">
                    {["90", "180", "270"].map((d) => (
                      <button
                        key={d}
                        onClick={() => setParams((p) => ({ ...p, degrees: d }))}
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          (params.degrees ?? "90") === d
                            ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                            : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25"
                        }`}
                      >
                        {d}°
                      </button>
                    ))}
                  </div>
                </ParamRow>
              )}
              {(toolId === "watermark" || toolId === "page-numbers") && (
                <ParamRow label="Watermark text">
                  <input
                    value={params.text ?? "CONFIDENTIAL"}
                    onChange={(e) => setParams((p) => ({ ...p, text: e.target.value }))}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 focus:border-indigo-400/60 focus:outline-none"
                  />
                </ParamRow>
              )}
              {toolId === "remove-pages" && (
                <ParamRow label="Pages to remove">
                  <input
                    value={params.pages ?? ""}
                    onChange={(e) => setParams((p) => ({ ...p, pages: e.target.value }))}
                    placeholder='e.g. 2, 5-8 — page numbers to delete'
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                  />
                </ParamRow>
              )}
              {toolId === "crop" && (
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { key: "top", label: "Top %" },
                    { key: "bottom", label: "Bottom %" },
                    { key: "left", label: "Left %" },
                    { key: "right", label: "Right %" },
                  ].map((m) => (
                    <ParamRow key={m.key} label={m.label}>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        value={params[m.key] ?? ""}
                        onChange={(e) => setParams((p) => ({ ...p, [m.key]: e.target.value }))}
                        placeholder="0"
                        className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                      />
                    </ParamRow>
                  ))}
                </div>
              )}
              {toolId === "redact" && (
                <ParamRow label="Text to redact (comma separated)">
                  <input
                    value={params.words ?? ""}
                    onChange={(e) => setParams((p) => ({ ...p, words: e.target.value }))}
                    placeholder='e.g. GSTIN, 91XXXXXXXXXX, secret-phrase'
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                  />
                </ParamRow>
              )}
              {(toolId === "protect" || toolId === "unlock") && (
                <ParamRow label="Password">
                  <input
                    type="password"
                    value={params.password ?? ""}
                    onChange={(e) => setParams((p) => ({ ...p, password: e.target.value }))}
                    placeholder={toolId === "protect" ? "Set a password (min 4 chars)" : "Password of the PDF"}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                  />
                </ParamRow>
              )}
              {toolId === "pdf-to-pdfa" && (
                <ParamRow label="PDF/A level">
                  <div className="flex gap-2">
                    {[
                      { v: "1b", label: "1b · PDF 1.4" },
                      { v: "2b", label: "2b · PDF 1.7" },
                      { v: "3b", label: "3b · embedded files" },
                    ].map((d) => (
                      <button
                        key={d.v}
                        onClick={() => setParams((p) => ({ ...p, level: d.v }))}
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          (params.level ?? "1b") === d.v
                            ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                            : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25"
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </ParamRow>
              )}
              {toolId === "translate" && (
                <ParamRow label="Translate to">
                  <div className="flex flex-wrap gap-2">
                    {[
                      { v: "hi", label: "Hindi" },
                      { v: "en", label: "English" },
                      { v: "es", label: "Spanish" },
                      { v: "fr", label: "French" },
                      { v: "de", label: "German" },
                      { v: "pt", label: "Portuguese" },
                      { v: "ru", label: "Russian" },
                      { v: "ar", label: "Arabic" },
                      { v: "bn", label: "Bengali" },
                    ].map((d) => (
                      <button
                        key={d.v}
                        onClick={() => setParams((p) => ({ ...p, lang: d.v }))}
                        className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                          (params.lang ?? "hi") === d.v
                            ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                            : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25"
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </ParamRow>
              )}
              {toolId === "mirror" && (
                <ParamRow label="Mirror direction">
                  <div className="flex gap-2">
                    {[
                      { v: "horizontal", label: "Horizontal (left ↔ right)" },
                      { v: "vertical", label: "Vertical (up ↓ down)" },
                    ].map((d) => (
                      <button
                        key={d.v}
                        onClick={() => setParams((p) => ({ ...p, axis: d.v }))}
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          (params.axis ?? "horizontal") === d.v
                            ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                            : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25"
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </ParamRow>
              )}
              {toolId === "add-blank-pages" && (
                <div className="grid grid-cols-2 gap-3">
                  <ParamRow label="Number of blank pages">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={params.count ?? "1"}
                      onChange={(e) => setParams((p) => ({ ...p, count: e.target.value }))}
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 focus:border-indigo-400/60 focus:outline-none"
                    />
                  </ParamRow>
                  <ParamRow label="Insert after page (optional)">
                    <input
                      type="number"
                      min={1}
                      value={params.after ?? ""}
                      onChange={(e) => setParams((p) => ({ ...p, after: e.target.value }))}
                      placeholder="end of document"
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                    />
                  </ParamRow>
                </div>
              )}
              {toolId === "metadata" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { key: "title", label: "Title" },
                    { key: "author", label: "Author" },
                    { key: "subject", label: "Subject" },
                    { key: "keywords", label: "Keywords" },
                  ].map((m) => (
                    <ParamRow key={m.key} label={m.label}>
                      <input
                        value={params[m.key] ?? ""}
                        onChange={(e) => setParams((p) => ({ ...p, [m.key]: e.target.value }))}
                        placeholder={m.key === "keywords" ? "comma, separated" : `Set ${m.label.toLowerCase()}`}
                        className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                      />
                    </ParamRow>
                  ))}
                </div>
              )}
              {toolId === "sign" && (
                <div className="space-y-3">
                  <SignaturePad onChange={setSignaturePng} />
                  <ParamRow label="Printed name (optional)">
                    <input
                      value={params.name ?? ""}
                      onChange={(e) => setParams((p) => ({ ...p, name: e.target.value }))}
                      placeholder="e.g. Aarav Sharma"
                      className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-400/60 focus:outline-none"
                    />
                  </ParamRow>
                </div>
              )}
            </div>

            {toolId === "edit" && files.length > 0 ? (
              <EditPdfEditor key={files[0].id} file={files[0].file} />
            ) : toolId === "extract-pages" && files.length > 0 ? (
              <ExtractPages key={files[0].id} file={files[0].file} />
            ) : toolId === "pdf-forms" && files.length > 0 ? (
              <FormsFiller key={files[0].id} file={files[0].file} />
            ) : toolId === "read-aloud" && files.length > 0 ? (
              <ReadAloudPanel key={files[0].id} file={files[0].file} />
            ) : aiTool ? (
              <div className="mt-5 space-y-4">
                {activeFile && tool.accepts.includes("pdf") && (
                  <div className="h-72 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
                    <PreviewPane file={activeFile} />
                  </div>
                )}
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
                  <p className="flex items-center gap-1.5 border-b border-white/5 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-widest text-slate-500">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-400" /> AI Panel
                  </p>
                  <div className="h-[420px]">
                    <AiPanel file={activeFile} initialTab={aiTab} />
                  </div>
                </div>
              </div>
            ) : (
              <button
                onClick={execute}
                disabled={run.status === "running"}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:scale-[1.01] hover:opacity-95 disabled:opacity-50"
              >
                {run.status === "running" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Processing…
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" /> Run {tool.name}
                  </>
                )}
              </button>
            )}

            {run.status === "done" && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3.5 py-2.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> {run.message}
              </div>
            )}
            {run.status === "error" && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{run.message}</span>
              </div>
            )}
            {ocrText && (
              <div className="mt-3 rounded-xl border border-cyan-400/20 bg-white/[0.03] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Extracted text</p>
                  <span className="rounded-full bg-cyan-400/10 px-2 py-0.5 text-[10px] text-cyan-300">{ocrMode}</span>
                </div>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-[12px] leading-relaxed text-slate-300">{ocrText}</pre>
              </div>
            )}
            {extractedText && (
              <div className="mt-3 rounded-xl border border-cyan-400/20 bg-white/[0.03] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Extracted text</p>
                  <span className="rounded-full bg-cyan-400/10 px-2 py-0.5 text-[10px] text-cyan-300">.txt downloaded</span>
                </div>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-[12px] leading-relaxed text-slate-300">{extractedText}</pre>
              </div>
            )}
            {pdfaReport && (
              <div className="mt-3 rounded-xl border border-cyan-400/20 bg-white/[0.03] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">PDF/A compliance report</p>
                  <span className="rounded-full bg-cyan-400/10 px-2 py-0.5 text-[10px] text-cyan-300">{pdfaReport.label}</span>
                </div>
                <ul className="space-y-1.5 text-[12px] text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    Mode:{" "}
                    {pdfaReport.mode === "ghostscript"
                      ? "Ghostscript — fully certified"
                      : "Built-in converter (PyMuPDF)"}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    PDF version: {pdfaReport.pdf_version}
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    Output intent: {pdfaReport.output_intent}
                  </li>
                  <li className="flex items-center gap-2">
                    {pdfaReport.fonts_embedded ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    )}
                    Fonts embedded:{" "}
                    {pdfaReport.fonts_embedded
                      ? "yes"
                      : `no — ${pdfaReport.unembedded_fonts.join(", ") || "unknown"}`}
                  </li>
                </ul>
                {pdfaReport.warnings.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-white/5 pt-2 text-[11px] leading-relaxed text-amber-300/80">
                    {pdfaReport.warnings.map((w, i) => (
                      <li key={i}>• {w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* iLovePDF-style rich content: description, steps, FAQ, related tools */}
            <ToolInfoSection toolId={toolId} />
          </div>
        </main>

      </div>
    </div>
  );
}

function ParamRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-medium text-slate-400">{label}</span>
      {children}
    </label>
  );
}
