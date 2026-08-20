export interface ToolContent {
  /** longer, SEO-friendly description shown under the tool heading */
  longDescription: string;
  /** numbered steps explaining how to use the tool */
  steps: string[];
  /** per-tool FAQ */
  faq: { q: string; a: string }[];
}

export const TOOL_CONTENT: Record<string, ToolContent> = {
  merge: {
    longDescription:
      "Combine multiple PDFs into a single document — in the order you want. Drag files into the list, reorder individual pages with the visual editor, then download the merged result. Everything runs in your browser, so your files never leave your device.",
    steps: [
      "Add two or more PDF files — drag & drop or click to browse.",
      "Reorder pages using the arrows or drag-and-drop in the page list.",
      "Click 'Run Merge PDF' — the combined file downloads instantly.",
    ],
    faq: [
      {
        q: "Can I merge different types of files?",
        a: "No — Merge PDF works on PDF files only. To combine PDFs with images, first convert the images to PDF (Images → PDF), then merge.",
      },
      {
        q: "Is there a limit on how many files I can merge?",
        a: "On the free plan you can merge up to 5 files per task. Premium removes the limit.",
      },
    ],
  },
  split: {
    longDescription:
      "Extract specific pages or page ranges from a PDF. Split every page into its own PDF, or pull out just the pages you need — perfect for separating invoices, chapters or sections.",
    steps: [
      "Upload the PDF you want to split.",
      "Optional: enter page ranges like 1-3, 5, 8-10 to group pages.",
      "Run Split — you get a ZIP of the individual PDFs.",
    ],
    faq: [
      {
        q: "How do I split every page into separate PDFs?",
        a: "Leave the page range field blank — each page becomes its own PDF, bundled in a ZIP file.",
      },
      {
        q: "Can I split a specific section only?",
        a: "Yes. Enter the range, e.g. '2-5' to extract just pages 2 to 5 as one PDF.",
      },
    ],
  },
  compress: {
    longDescription:
      "Shrink heavy PDFs by re-encoding the embedded images. Ideal before emailing, uploading or archiving — quality is controlled by a simple slider so you decide the trade-off between size and sharpness.",
    steps: [
      "Upload a PDF (the heavier the file, the more you save).",
      "Pick a quality level with the slider — 60% is a good default.",
      "Run Compress and download your smaller PDF.",
    ],
    faq: [
      {
        q: "How much can the file size be reduced?",
        a: "Most image-heavy PDFs drop by 40–80%. Scanned documents without images barely shrink.",
      },
      {
        q: "Will the text still be searchable after compression?",
        a: "Yes — compression re-encodes images but preserves the text layer completely.",
      },
    ],
  },
  rotate: {
    longDescription:
      "Fix scans that came out sideways. Rotate every page of a PDF by 90°, 180° or 270° in one click, and download a corrected document ready to share.",
    steps: [
      "Upload the PDF with the rotated pages.",
      "Choose 90°, 180° or 270°.",
      "Run Rotate — all pages turn together.",
    ],
    faq: [
      {
        q: "Can I rotate only some pages?",
        a: "Currently the whole document rotates. For per-page rotation, split the PDF first, rotate each part, then merge them back.",
      },
    ],
  },
  watermark: {
    longDescription:
      "Stamp 'CONFIDENTIAL', 'DRAFT' or any text across every page. Watermarks are tiled diagonally with adjustable opacity — a must-have for proposals, contracts and internal documents.",
    steps: [
      "Upload the PDF to watermark.",
      "Type the watermark text (default: CONFIDENTIAL) and set opacity.",
      "Run Watermark and download the stamped file.",
    ],
    faq: [
      {
        q: "Can I remove a watermark later?",
        a: "Our watermark is baked into the page content — it can't be removed afterwards, which is exactly what you want for protection.",
      },
      {
        q: "Is the watermark too faint?",
        a: "Increase the opacity value (up to 1.0) for a stronger stamp.",
      },
    ],
  },
  "page-numbers": {
    longDescription:
      "Add clean page numbers to the footer of every page — formatted as '3 / 12' so readers always know where they are. Perfect for reports, manuals and legal documents.",
    steps: [
      "Upload the PDF.",
      "Optionally set the starting number or a custom footer label.",
      "Run Page Numbers and download the numbered file.",
    ],
    faq: [
      {
        q: "Can I skip numbering the cover page?",
        a: "Not yet — numbering applies to every page. For a skip, split off the cover, number the rest, then merge.",
      },
    ],
  },
  "pdf-to-word": {
    longDescription:
      "Convert PDF to an editable Word document. Paragraphs, headings, tables and images are reconstructed so you can edit, comment and reformat instead of retyping.",
    steps: [
      "Upload the PDF file.",
      "Run 'PDF → Word'.",
      "Download the .docx and open it in Word or Google Docs.",
    ],
    faq: [
      {
        q: "Will the layout match my PDF exactly?",
        a: "Text, headings, tables and images are preserved. Highly complex multi-column layouts may need minor touch-ups.",
      },
      {
        q: "What about scanned PDFs?",
        a: "Run OCR first (or use PDF → Word with OCR on Premium) so the text can be extracted.",
      },
    ],
  },
  "pdf-to-excel": {
    longDescription:
      "Turn PDF tables into a real Excel workbook. Every table lands on its own worksheet with clean columns and rows — no more copy-paste mangling.",
    steps: [
      "Upload the PDF containing tables.",
      "Run 'PDF → Excel'.",
      "Open the .xlsx — each table is a separate sheet.",
    ],
    faq: [
      {
        q: "What if my PDF has no tables?",
        a: "Pages without tables are exported as a single-column text sheet so nothing is lost.",
      },
    ],
  },
  "word-to-pdf": {
    longDescription:
      "Convert Word documents (.docx / .doc) to PDF with the formatting locked in — fonts, margins and images render exactly as intended on any device.",
    steps: [
      "Upload your .docx or .doc file.",
      "Run 'Word → PDF'.",
      "Download the PDF — perfect for sharing and printing.",
    ],
    faq: [
      {
        q: "Do I need Word installed?",
        a: "No. Conversion runs on the server using LibreOffice (or Word if available), so any .docx works.",
      },
    ],
  },
  "excel-to-pdf": {
    longDescription:
      "Convert Excel spreadsheets (.xlsx / .xls) to PDF — each sheet becomes a formatted page with the header row repeated. Great for sharing data that must not be edited.",
    steps: [
      "Upload your .xlsx or .xls file.",
      "Run 'Excel → PDF'.",
      "Download the PDF — one page per sheet.",
    ],
    faq: [
      {
        q: "Will wide tables fit on the page?",
        a: "Output uses landscape A4 with scaled columns so wide sheets stay readable.",
      },
    ],
  },
  "ppt-to-pdf": {
    longDescription:
      "Convert PowerPoint decks (.pptx / .ppt) to PDF — every slide becomes a full-bleed page. The result is compact, portable and immune to font issues.",
    steps: [
      "Upload your .pptx or .ppt file.",
      "Run 'PPT → PDF'.",
      "Download the PDF and share it anywhere.",
    ],
    faq: [
      {
        q: "Are animations and transitions kept?",
        a: "No — slides are flattened to static pages, which is standard for PDF exports.",
      },
    ],
  },
  "pdf-to-ppt": {
    longDescription:
      "Export every PDF page as a full-bleed slide in a PowerPoint deck — 16:9 format. Perfect for turning a report into a presentation.",
    steps: [
      "Upload the PDF.",
      "Run 'PDF → PPT'.",
      "Download the .pptx — each page is one slide.",
    ],
    faq: [
      {
        q: "Can I edit the slides after conversion?",
        a: "Pages are images inside slides, so you can add text or shapes but not edit the original text.",
      },
    ],
  },
  "pdf-to-images": {
    longDescription:
      "Render every PDF page as a high-resolution PNG image, bundled in a ZIP. Useful for web content, social posts, or extracting a page as an image.",
    steps: [
      "Upload the PDF.",
      "Run 'PDF → Images'.",
      "Unzip the download — one PNG per page.",
    ],
    faq: [
      {
        q: "What resolution are the images?",
        a: "Pages are rendered at ~150 DPI — crisp enough for screens and most print uses.",
      },
    ],
  },
  "images-to-pdf": {
    longDescription:
      "Combine images (PNG, JPG, WebP, BMP) into a single PDF. Drag & drop to reorder, then download. Great for scanning photos, receipts or design assets into one clean document.",
    steps: [
      "Add one or more images — drag & drop works.",
      "Reorder them using the drag handles or arrows in the page list.",
      "Run 'Images → PDF' and download the result.",
    ],
    faq: [
      {
        q: "Can I mix PNG and JPG?",
        a: "Yes — any supported image type can be combined in the same PDF.",
      },
    ],
  },
  protect: {
    longDescription:
      "Password-protect your PDF with AES-256 encryption. Open the file, print it or edit it — only with the right password.",
    steps: [
      "Upload the PDF to protect.",
      "Set a password (at least 4 characters).",
      "Run Protect — the encrypted PDF downloads.",
    ],
    faq: [
      {
        q: "Is the encryption strong?",
        a: "Yes — AES-256, the same standard used by banks and governments.",
      },
      {
        q: "I forgot the password — can you recover it?",
        a: "No. Encryption is designed so nobody — including us — can bypass it. Keep the password safe.",
      },
    ],
  },
  unlock: {
    longDescription:
      "Remove password protection from a PDF you own. Enter the password once and download an unlocked copy you can open and edit freely.",
    steps: [
      "Upload the protected PDF.",
      "Enter the password.",
      "Run Unlock — the open PDF downloads.",
    ],
    faq: [
      {
        q: "What if I don't know the password?",
        a: "We can't unlock a PDF without the correct password — that would defeat the purpose of encryption. Only unlock files you own.",
      },
    ],
  },
  ocr: {
    longDescription:
      "Extract text from scanned PDFs and images with OCR (Optical Character Recognition). The recognized text is returned instantly — copy it, search it, or feed it into the AI tools.",
    steps: [
      "Upload a scanned PDF or image.",
      "Run OCR.",
      "Copy the extracted text shown on screen.",
    ],
    faq: [
      {
        q: "Which languages are supported?",
        a: "OCR supports English plus the most common world languages, including Hindi and Devanagari scripts.",
      },
      {
        q: "Can I get a searchable PDF instead of text?",
        a: "OCR currently returns text. For a searchable PDF, convert the result back to PDF after processing.",
      },
    ],
  },
  "ai-detect": {
    longDescription:
      "Upload any document and the AI identifies what it is — invoice, resume, contract, bank statement, ID and more — with a confidence score and suggested next actions.",
    steps: [
      "Upload a PDF.",
      "Open the AI panel and click 'Detect document type'.",
      "Review the detected type, confidence and suggested actions.",
    ],
    faq: [
      {
        q: "How accurate is detection?",
        a: "On common document types (invoices, resumes, contracts) accuracy is very high. Unusual layouts may show a lower confidence score.",
      },
    ],
  },
  "ai-summarize": {
    longDescription:
      "Get a structured summary of any document in seconds. Key points, action items and numbers are extracted from even 500-page reports, so you can skip the reading.",
    steps: [
      "Upload a PDF.",
      "Open the AI panel and click 'Generate summary'.",
      "Read the structured overview — key points at a glance.",
    ],
    faq: [
      {
        q: "Does it work on long documents?",
        a: "Yes — the AI processes the full text, so long contracts and reports work just as well as short files.",
      },
    ],
  },
  "ai-extract": {
    longDescription:
      "Pull structured fields out of invoices, resumes, contracts and forms — GSTIN, totals, names, skills, dates — into clean JSON or spreadsheets, ready for analysis.",
    steps: [
      "Upload the document (invoice, resume, contract…).",
      "Open the AI panel and click 'Extract structured fields'.",
      "Copy the JSON or export the fields to a spreadsheet.",
    ],
    faq: [
      {
        q: "What fields are extracted?",
        a: "The AI detects the document type first, then pulls the relevant fields — e.g. GSTIN and totals for invoices, skills for resumes, risky clauses for contracts.",
      },
    ],
  },
  "ai-chat": {
    longDescription:
      "Ask questions about your document and get answers with page-level citations. Every claim links back to the exact page it came from, so you can verify anything.",
    steps: [
      "Upload a PDF.",
      "Open the AI panel and switch to Chat.",
      "Ask a question — answers include the source page.",
    ],
    faq: [
      {
        q: "Are the answers reliable?",
        a: "Every answer cites the exact page it's based on, so you can verify claims before relying on them.",
      },
    ],
  },
  "remove-pages": {
    longDescription:
      "Delete specific pages from a PDF — enter pages like '2, 5-8' and download a trimmed document. Ideal for removing covers, blank pages or attachments you don't need.",
    steps: [
      "Upload the PDF.",
      "Enter the pages to delete, e.g. 2, 5-8.",
      "Run Remove Pages — the trimmed PDF downloads.",
    ],
    faq: [
      {
        q: "Can I remove pages from the middle of the file?",
        a: "Yes — any combination of individual pages and ranges works, e.g. '1, 3-4, 9'.",
      },
    ],
  },
  crop: {
    longDescription:
      "Visually select the area you want to keep — drag the box to move it and the white handles to resize it, just like iLovePDF. Great for removing scanner borders or white space around content. The crop applies to every page.",
    steps: [
      "Upload the PDF.",
      "Drag the crop box to select the area to keep on the page preview.",
      "Press Crop PDF and download the trimmed file.",
    ],
    faq: [
      {
        q: "Does the crop apply to all pages?",
        a: "Yes — one selection is applied to every page of the document. Use the page arrows to preview your selection on any page.",
      },
    ],
  },
  repair: {
    longDescription:
      "Recover PDFs that won't open — broken links, corrupt xref tables, damaged streams. PyMuPDF rebuilds the document structure and returns a clean, readable file.",
    steps: [
      "Upload the corrupt or broken PDF.",
      "Run Repair.",
      "Download the recovered PDF and open it.",
    ],
    faq: [
      {
        q: "Can every PDF be repaired?",
        a: "Most common corruption is fixable. Heavily damaged or truncated files may not recover fully.",
      },
    ],
  },
  redact: {
    longDescription:
      "Permanently black out sensitive information — account numbers, GSTIN, names, addresses. Redaction removes the text from the file itself (not just paints over it), so nothing can be recovered.",
    steps: [
      "Upload the PDF.",
      "Enter the words or phrases to redact, comma separated.",
      "Run Redact — the content is permanently removed.",
    ],
    faq: [
      {
        q: "Is a redacted PDF really safe to share?",
        a: "Yes — the text is removed from the content stream, not hidden under a black box. Metadata is also stripped for maximum safety.",
      },
      {
        q: "Can I redact exact phrases?",
        a: "Absolutely — enter full phrases like 'GSTIN: 27ABCDE1234F1Z5' and every occurrence is removed.",
      },
    ],
  },
  "pdf-to-markdown": {
    longDescription:
      "Convert PDF to clean Markdown with automatic heading detection — perfect for developers, documentation and LLM/RAG pipelines. Font sizes become # headings, paragraphs stay readable.",
    steps: [
      "Upload the PDF.",
      "Run 'PDF → Markdown'.",
      "Download the .md file — headings, paragraphs and lists preserved.",
    ],
    faq: [
      {
        q: "How are headings detected?",
        a: "Font size drives the heading level: large titles become H1, section titles H2/H3, and body text stays as paragraphs.",
      },
      {
        q: "Is this AI-powered?",
        a: "It's deterministic and instant — no LLM needed, so it's free and works offline.",
      },
    ],
  },
  "extract-text": {
    longDescription:
      "Pull every word out of a PDF into a clean .txt file — perfect for quotes, research notes, translations or feeding text into other tools. Runs entirely in your browser with pdf.js.",
    steps: [
      "Upload the PDF.",
      "Run 'PDF → Text'.",
      "The extracted text is shown on screen and a .txt file downloads automatically.",
    ],
    faq: [
      {
        q: "Will the text keep its layout?",
        a: "Text is extracted in reading order with rough line breaks preserved — enough for quotes and notes, not a pixel-perfect layout.",
      },
      {
        q: "What about scanned PDFs?",
        a: "Scans have no text layer — run OCR first, then use PDF → Text on the result.",
      },
    ],
  },
  organize: {
    longDescription:
      "Reorder, remove and arrange the pages of a single PDF with a visual editor. Drag rows, use the arrows, or drop pages you don't need — the same page editor that powers Merge PDF.",
    steps: [
      "Upload the PDF.",
      "Drag pages into the order you want, or use the arrows.",
      "Remove unwanted pages, then run Organize to download the result.",
    ],
    faq: [
      {
        q: "Can I combine files while organizing?",
        a: "For combining multiple files use Merge PDF — it has the same visual page editor.",
      },
      {
        q: "Is my arrangement saved?",
        a: "No — the order lives only in your browser until you download the organized PDF.",
      },
    ],
  },
  flatten: {
    longDescription:
      "Make form fields and annotations permanent so they can't be edited or filled in again. Ideal for locking signed forms, contracts and questionnaires before sharing.",
    steps: [
      "Upload the PDF with form fields or annotations.",
      "Run Flatten PDF.",
      "Download — fields are now locked static content.",
    ],
    faq: [
      {
        q: "Can I still fill the form after flattening?",
        a: "No — that's the point. Flattening bakes the current state in so nobody can change it.",
      },
    ],
  },
  "reverse-pages": {
    longDescription:
      "Flip the entire page order of a PDF in one click. Handy for fixing documents that were scanned or compiled backwards.",
    steps: [
      "Upload the PDF.",
      "Run Reverse Pages.",
      "Download — page 1 is now the old last page.",
    ],
    faq: [
      {
        q: "Does it work on the whole document?",
        a: "Yes — the order of every page is reversed. For selective reordering use Organize PDF.",
      },
    ],
  },
  "add-blank-pages": {
    longDescription:
      "Insert blank pages anywhere in a PDF — after a specific page or at the end. Great for separating sections, adding back-cover pages or leaving space for notes.",
    steps: [
      "Upload the PDF.",
      "Set how many blank pages to add, and optionally after which page.",
      "Run — blank pages appear exactly where you asked.",
    ],
    faq: [
      {
        q: "What size are the blank pages?",
        a: "Each blank page matches the size of the page it follows.",
      },
    ],
  },
  mirror: {
    longDescription:
      "Flip every page horizontally (left ↔ right) or vertically (top ↔ bottom). Useful for transfer designs, reverse-printed labels and prepping files for printing.",
    steps: [
      "Upload the PDF.",
      "Choose Horizontal or Vertical.",
      "Run Mirror — pages are flipped and re-embedded as images.",
    ],
    faq: [
      {
        q: "Is the text still selectable after mirroring?",
        a: "Mirroring rasterizes pages to images, so text becomes part of the picture — fine for print and viewing, not for editing.",
      },
    ],
  },
  metadata: {
    longDescription:
      "View and edit a PDF's metadata — title, author, subject and keywords. Great for organizing your library or cleaning up exported files before sharing.",
    steps: [
      "Upload the PDF.",
      "Fill in the fields you want to set.",
      "Run Edit Metadata and download the updated file.",
    ],
    faq: [
      {
        q: "Does editing metadata change the content?",
        a: "No — only the document properties change. The pages stay exactly the same.",
      },
    ],
  },
  "svg-to-pdf": {
    longDescription:
      "Convert SVG vector graphics to a PDF sized exactly to the artwork. Perfect for logos, icons and vector illustrations that need to go into documents or print.",
    steps: [
      "Upload an .svg file.",
      "Run 'SVG → PDF'.",
      "Download the PDF — one page sized to the graphic.",
    ],
    faq: [
      {
        q: "Is the result vector or raster?",
        a: "The SVG is rendered at high resolution and embedded as an image — crisp for most uses but not infinitely scalable.",
      },
    ],
  },
  sign: {
    longDescription:
      "Sign a PDF right in your browser — draw your signature with your mouse or finger, add your printed name and the date, and download the signed document. Nothing is uploaded.",
    steps: [
      "Upload the PDF you need to sign.",
      "Draw your signature on the pad and enter your name (optional).",
      "Run Sign PDF — signature, name and today's date land on the last page.",
    ],
    faq: [
      {
        q: "Is my signature legally binding?",
        a: "This adds a handwritten-style signature image to the document. For regulated e-signatures (DSC/eSign), use a certified service.",
      },
      {
        q: "Where does the signature go?",
        a: "Bottom-right of the last page, with a guide line below it.",
      },
    ],
  },
  "html-to-pdf": {
    longDescription:
      "Turn any public webpage into a PDF that looks exactly like the live site — paste a URL and download a faithful, browser-quality copy of the article, report or page. Great for archiving or sharing without a link.",
    steps: [
      "Paste a public webpage URL (http/https).",
      "Run URL → PDF.",
      "Download the rendered PDF.",
    ],
    faq: [
      {
        q: "Will the PDF look like the actual website?",
        a: "Yes — the page is rendered in a real headless browser, so layouts, colors, images and styling match the live site. With Playwright installed it renders with full fidelity, including JavaScript-heavy pages.",
      },
      {
        q: "Will JavaScript-heavy pages render?",
        a: "Yes — the page is loaded in a real browser engine, so pages that build content with JavaScript are captured just like in Chrome. Pages hidden behind a login cannot be captured.",
      },
    ],
  },
  "extract-pages": {
    longDescription:
      "Pick exactly which pages you need from a PDF using a visual thumbnail grid — then extract them as a single PDF or as separate PDFs in a ZIP. Perfect for pulling out signatures pages, invoices or chapters.",
    steps: [
      "Upload the PDF.",
      "Click thumbnails to select the pages you want (Select all / none toggles included).",
      "Choose 'One PDF' or 'Separate PDFs (ZIP)', then Extract.",
    ],
    faq: [
      {
        q: "What's the difference from Remove Pages?",
        a: "Remove Pages deletes pages from the file. Extract Pages keeps only the pages you pick and creates a brand new file from them — the original is untouched.",
      },
    ],
  },
  "pdf-to-pdfa": {
    longDescription:
      "Convert a PDF to an archive-safe PDF/A file with an embedded sRGB color profile, identification metadata and a compliance report. Pick the level that fits your use case — PDF/A-1b (classic, PDF 1.4), PDF/A-2b (modern, PDF 1.7) or PDF/A-3b (allows embedded files). Ideal for long-term storage, court filings and records that must stay readable for decades.",
    steps: [
      "Upload the PDF.",
      "Choose a PDF/A level (1b, 2b or 3b).",
      "Run 'PDF → PDF/A' and download the archive-safe file.",
    ],
    faq: [
      {
        q: "What do the levels mean?",
        a: "1b is the classic archival format (PDF 1.4, strictest about old viewers), 2b is the modern standard (PDF 1.7, better compression), and 3b adds support for embedding other files inside the PDF/A. All use conformance level B — for fully accessible 'A' level you need tagged PDFs.",
      },
      {
        q: "Is this fully certified PDF/A?",
        a: "The file is converted with PDF/A identification metadata, an embedded sRGB ICC color profile and a proper OutputIntent, then cleaned — plus you get a compliance report (fonts embedded, output intent, PDF version). Strict validators (veraPDF) may still flag edge cases like unembedded fonts. When Ghostscript is installed on the server it is used instead for fully certified output.",
      },
    ],
  },
  scan: {
    longDescription:
      "Turn your camera into a scanner — capture photos of documents, receipts or notes and bundle them into a single PDF. You can also add existing images alongside camera shots.",
    steps: [
      "Click 'Start camera' and allow camera access.",
      "Capture each page with the Capture button (or add image files).",
      "Remove any bad shots, then 'Convert to PDF'.",
    ],
    faq: [
      {
        q: "Does my camera need to be on?",
        a: "No — you can also add image files from your device. The camera just makes scanning faster.",
      },
      {
        q: "Is anything uploaded?",
        a: "No — photos are captured and converted entirely in your browser.",
      },
    ],
  },
  edit: {
    longDescription:
      "Add text, images, rectangles, circles and lines anywhere on any page with a full visual editor. Click a tool, click the page, then drag to move — everything runs in your browser.",
    steps: [
      "Upload the PDF you want to edit.",
      "Pick a tool (text, image, shape), then click on the page to place it.",
      "Click an element to select it — drag to move, edit text in the bar, or hit Delete.",
      "Flip through pages with the arrows, then Download the edited PDF.",
    ],
    faq: [
      {
        q: "Can I edit existing text in the PDF?",
        a: "Not yet — the editor adds new text, images and shapes on top. Editing the original words requires a full text engine.",
      },
      {
        q: "Does the original layout change?",
        a: "No — your additions are drawn over the existing pages; the original content stays untouched.",
      },
    ],
  },
  compare: {
    longDescription:
      "Upload two versions of a document and get a side-by-side comparison — pages are matched, pixel differences are detected, and changed pages are highlighted in red with a change report. Perfect for reviewing contract revisions or catching what changed between drafts.",
    steps: [
      "Upload the original PDF and the revised PDF.",
      "Run Compare — pages are matched and diffed automatically.",
      "Download the comparison PDF showing both versions side-by-side with changed pages flagged.",
    ],
    faq: [
      {
        q: "How does it detect changes?",
        a: "Each page pair is rendered and compared pixel-by-pixel. Pages with more than a small fraction of different pixels are flagged as changed and highlighted.",
      },
      {
        q: "What if the page counts differ?",
        a: "Pages are compared positionally — extra pages in one file are reported as added/removed in the change report.",
      },
    ],
  },
  "pdf-forms": {
    longDescription:
      "Detect fillable form fields in a PDF, fill them in right in your browser and flatten the result so the answers become permanent. Great for pre-filling applications, tax forms and questionnaires before printing or sending.",
    steps: [
      "Upload a PDF that contains form fields.",
      "Fill in the detected fields (text boxes, checkboxes, dropdowns).",
      "Run Fill Forms — answers are embedded and the form is flattened so nothing can be edited.",
    ],
    faq: [
      {
        q: "Which field types are supported?",
        a: "Text fields, checkboxes and dropdown/choice fields. Signature fields can't be drawn in your browser, so they're listed but skipped.",
      },
      {
        q: "Is anything uploaded?",
        a: "No — forms are detected, filled and flattened entirely in your browser.",
      },
    ],
  },
  translate: {
    longDescription:
      "Translate a PDF into another language with the layout preserved — text is extracted, translated by AI and re-placed at the same positions with proper font support for Hindi, Bengali, Arabic and other scripts. Ideal for sharing contracts, manuals and reports across languages.",
    steps: [
      "Upload the PDF.",
      "Pick the target language (Hindi, Bengali, Arabic, Spanish, French, German, etc.).",
      "Run Translate — text is re-rendered in place on each page.",
    ],
    faq: [
      {
        q: "Does the layout stay the same?",
        a: "Yes — each text block is translated and drawn at its original position and size. Long translations may overflow their box slightly.",
      },
      {
        q: "Is the result searchable?",
        a: "Yes — translated text is real text (not an image), so it can be copied, searched and read aloud.",
      },
    ],
  },
  "ocr-searchable": {
    longDescription:
      "Make scanned PDFs searchable and copyable. Upload a scanned document (from a scanner, phone camera, or photocopier) or any PDF where text is an image rather than real text. The tool recognizes the text and adds an invisible layer — the visual appearance stays the same, but you can now search, select and copy the words.",
    steps: [
      "Upload a PDF where the text is an image (scan, photo, or print-to-PDF).",
      "Run Searchable OCR — each page is analyzed for text.",
      "Download the same-looking PDF — but now with selectable, searchable text.",
    ],
    faq: [
      {
        q: "What kind of file should I upload?",
        a: "Any scanned PDF where you can see text but can't select or search it. This includes files scanned with a flatbed scanner, photos of documents, or PDFs created from photocopiers. If you can already select and copy text in the PDF, you don't need this tool.",
      },
      {
        q: "Is the original image changed?",
        a: "No — the scanned image stays exactly as it was. Only an invisible searchable text layer is added on top.",
      },
      {
        q: "Which languages are supported?",
        a: "OCR works best with Latin scripts (English). Hindi, Bengali and other scripts are also supported via AI-powered vision. Text is recognized and placed with per-word accuracy.",
      },
    ],
  },
  "remove-blank-pages": {
    longDescription:
      "Automatically find and remove blank or near-empty pages from a PDF — great for cleaning up scans that picked up blank sheets, exported documents with trailing empty pages or double-sided scans gone wrong.",
    steps: [
      "Upload the PDF.",
      "Run Remove Blank Pages — every page is analyzed for content.",
      "Download the cleaned PDF and see which pages were removed in the report.",
    ],
    faq: [
      {
        q: "What counts as blank?",
        a: "Pages with almost no ink — a small amount of noise or a page number is still removed; pages with real content (text, images, tables) are kept.",
      },
      {
        q: "Can I undo it?",
        a: "The original file is untouched — you always keep the uploaded PDF. Only the download is cleaned.",
      },
    ],
  },
  "read-aloud": {
    longDescription:
      "Listen to any PDF — the text is read aloud in your browser with play/pause, speed control and per-page navigation. Great for multitasking, proofreading or accessibility. Everything runs locally via your browser's built-in speech engine.",
    steps: [
      "Upload the PDF.",
      "Press Play — the first page is read aloud.",
      "Skip pages or adjust the speed with the controls.",
    ],
    faq: [
      {
        q: "Does it need internet?",
        a: "No — the browser's built-in speech synthesis does the reading, so it works offline.",
      },
      {
        q: "Which voices are available?",
        a: "Whatever voices your browser/OS has installed — you can pick from them in the voice dropdown.",
      },
    ],
  },
};
