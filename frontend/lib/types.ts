export type ToolId =
  | "merge"
  | "split"
  | "compress"
  | "rotate"
  | "watermark"
  | "page-numbers"
  | "protect"
  | "unlock"
  | "pdf-to-word"
  | "pdf-to-excel"
  | "word-to-pdf"
  | "excel-to-pdf"
  | "ppt-to-pdf"
  | "pdf-to-ppt"
  | "pdf-to-images"
  | "images-to-pdf"
  | "ocr"
  | "ai-detect"
  | "ai-summarize"
  | "ai-extract"
  | "ai-chat"
  | "remove-pages"
  | "crop"
  | "repair"
  | "redact"
  | "pdf-to-markdown"
  | "extract-text"
  | "organize"
  | "flatten"
  | "reverse-pages"
  | "add-blank-pages"
  | "mirror"
  | "metadata"
  | "svg-to-pdf"
  | "sign"
  | "html-to-pdf"
  | "edit"
  | "extract-pages"
  | "pdf-to-pdfa"
  | "scan"
  | "compare"
  | "pdf-forms"
  | "translate"
  | "ocr-searchable"
  | "remove-blank-pages"
  | "read-aloud";

export type ToolGroup = "convert" | "organize" | "secure" | "ai" | "client";

export interface ToolDef {
  id: ToolId;
  name: string;
  description: string;
  group: ToolGroup;
  /** runs fully in the browser (privacy-first) */
  clientSide: boolean;
  accepts: ("pdf" | "image" | "docx" | "xlsx" | "pptx" | "svg")[];
  multipleFiles?: boolean;
  icon: string;
}

export interface StudioFile {
  id: string;
  file: File;
  size: number;
  name: string;
}

export interface DetectionResult {
  type: string;
  confidence: number;
  evidence: string[];
  suggested_actions: string[];
}

export interface Citation {
  file: string;
  file_id: number;
  page: number;
  snippet: string;
  score: number;
}

export interface ChatResult {
  answer: string;
  citations: Citation[];
  mode: "llm" | "retrieval";
  sources: { file_id: number; name: string; pages: number }[];
}

export interface ExtractResult {
  type: string;
  detected_type: string;
  fields: Record<string, string>;
  line_items?: unknown[];
  risky_clauses?: string[];
  skills?: string[];
}

export interface ApiHealth {
  status: string;
  ai_configured: boolean;
  providers: string[];
}
