const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:1000";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function postFile(
  endpoint: string,
  files: File[],
  extra: Record<string, string> = {},
): Promise<Blob> {
  const form = new FormData();
  if (files.length === 1 && !endpoint.includes("merge") && !endpoint.includes("images-to-pdf")) {
    form.append("file", files[0]);
  } else {
    files.forEach((f) => form.append("files", f));
  }
  Object.entries(extra).forEach(([k, v]) => form.append(k, v));

  const res = await fetch(`${API}${endpoint}`, { method: "POST", body: form });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      msg = j.detail ?? msg;
    } catch {
      /* non-json body */
    }
    throw new ApiError(res.status, msg);
  }
  return res.blob();
}

async function postJson<T>(
  endpoint: string,
  files: File[],
  extra: Record<string, string> = {},
): Promise<T> {
  const form = new FormData();
  if (files.length === 1) form.append("file", files[0]);
  else files.forEach((f) => form.append("files", f));
  Object.entries(extra).forEach(([k, v]) => form.append(k, v));

  const res = await fetch(`${API}${endpoint}`, { method: "POST", body: form });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export type ToolReport = Record<string, unknown>;

async function postToolReport(
  endpoint: string,
  form: FormData,
): Promise<{ blob: Blob; report: ToolReport | null }> {
  const res = await fetch(`${API}${endpoint}`, { method: "POST", body: form });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const j = await res.json();
      msg = j.detail ?? msg;
    } catch {
      /* non-json body */
    }
    throw new ApiError(res.status, msg);
  }
  let report: ToolReport | null = null;
  const h = res.headers.get("X-Tool-Report");
  if (h) {
    try {
      report = JSON.parse(h) as ToolReport;
    } catch {
      /* unparsable header — ignore */
    }
  }
  return { blob: await res.blob(), report };
}

export type PdfaReport = {
  level: string;
  label: string;
  mode: "pymupdf" | "ghostscript";
  pages: number | null;
  fonts_embedded: boolean | null;
  unembedded_fonts: string[];
  output_intent: string;
  pdf_version: string;
  warnings: string[];
};

export const api = {
  convert: (tool: string, files: File[], extra: Record<string, string> = {}) =>
    postFile(`/api/convert/${tool}`, files, extra),
  pdfa: async (file: File, level: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("level", level);
    const res = await fetch(`${API}/api/convert/pdf-to-pdfa`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const j = await res.json();
        msg = j.detail ?? msg;
      } catch {
        /* non-json body */
      }
      throw new ApiError(res.status, msg);
    }
    let report: PdfaReport | null = null;
    const h = res.headers.get("X-Pdfa-Report");
    if (h) {
      try {
        report = JSON.parse(h) as PdfaReport;
      } catch {
        /* unparsable header — ignore */
      }
    }
    return { blob: await res.blob(), report };
  },
  compare: (a: File, b: File) => {
    const form = new FormData();
    form.append("files", a);
    form.append("files", b);
    return postToolReport("/api/convert/compare", form);
  },
  translate: (file: File, lang: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("lang", lang);
    return postToolReport("/api/convert/translate", form);
  },
  ocrSearchable: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return postToolReport("/api/convert/ocr-searchable", form);
  },
  removeBlankPages: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return postToolReport("/api/convert/remove-blank-pages", form);
  },
  ai: {
    ocr: (file: File) => postJson<{ text: string; mode: string }>("/api/ai/ocr", [file]),
    detect: (file: File) =>
      postJson<import("./types").DetectionResult>("/api/ai/detect", [file]),
    summarize: (file: File) =>
      postJson<{ summary: string; mode: string; type?: string }>("/api/ai/summarize", [file]),
    extract: (file: File, docType?: string) =>
      postJson<import("./types").ExtractResult>(
        "/api/ai/extract",
        [file],
        docType ? { doc_type: docType } : {},
      ),
    chat: (file: File, question: string) =>
      postJson<import("./types").ChatResult>("/api/ai/chat", [file], { question }),
  },
  health: () => fetch(`${API}/api/health`).then((r) => r.json()),
};

/** Convert a Uint8Array into a Blob (handles TS 5.9's generic ArrayBufferLike typing). */
export function blobFromBytes(bytes: Uint8Array, type: string): Blob {
  const copy = new Uint8Array(bytes);
  return new Blob([copy.buffer], { type });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function outputName(tool: string, original: string): string {
  const base = original.replace(/\.\w+$/, "");
  const map: Record<string, string> = {
    "pdf-to-word": `${base}.docx`,
    "pdf-to-excel": `${base}.xlsx`,
    "word-to-pdf": `${base}.pdf`,
    "excel-to-pdf": `${base}.pdf`,
    "ppt-to-pdf": `${base}.pdf`,
    "pdf-to-ppt": `${base}.pptx`,
    merge: "merged.pdf",
    split: "split-pages.zip",
    compress: `${base}-compressed.pdf`,
    rotate: `${base}-rotated.pdf`,
    watermark: `${base}-watermarked.pdf`,
    "page-numbers": `${base}-numbered.pdf`,
    protect: `${base}-protected.pdf`,
    unlock: `${base}-unlocked.pdf`,
    "pdf-to-images": `${base}-images.zip`,
    "images-to-pdf": "images.pdf",
    "remove-pages": `${base}-trimmed.pdf`,
    crop: `${base}-cropped.pdf`,
    repair: `${base}-repaired.pdf`,
    redact: `${base}-redacted.pdf`,
    "pdf-to-markdown": `${base}.md`,
    "extract-text": `${base}.txt`,
    organize: `${base}-organized.pdf`,
    flatten: `${base}-flattened.pdf`,
    "reverse-pages": `${base}-reversed.pdf`,
    "add-blank-pages": `${base}-blank.pdf`,
    "remove-blank-pages": `${base}-cleaned.pdf`,
    mirror: `${base}-mirrored.pdf`,
    metadata: `${base}-meta.pdf`,
    "svg-to-pdf": `${base}.pdf`,
    sign: `${base}-signed.pdf`,
    "html-to-pdf": "webpage.pdf",
    "pdf-to-pdfa": `${base}-pdfa.pdf`,
    translate: `${base}-translated.pdf`,
  };
  return map[tool] ?? `output-${tool}.bin`;
}
