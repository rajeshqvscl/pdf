"""AI features: document detection, summarization, structured extraction and
chat-with-citations. Uses the LLM when a key is configured; otherwise falls
back to deterministic heuristics so the platform still works out of the box.
"""
from __future__ import annotations

import math
import re
from collections import Counter
from pathlib import Path

from . import pdf_utils
from .llm_client import complete, extract_json

# --------------------------------------------------------------------------
# Keyword banks for detection
# --------------------------------------------------------------------------
DOC_PATTERNS: dict[str, dict] = {
    "invoice": {
        "keywords": [
            "invoice", "gstin", "gst", "tax invoice", "bill to", "invoice no",
            "invoice number", "amount payable", "total amount", "due date",
            "cgst", "sgst", "igst", "hsn", "sac code", "po number", "vendor",
        ],
        "actions": [
            "Extract invoice fields to Excel",
            "Summarize charges",
            "Convert to Excel",
            "Generate reimbursement report",
        ],
    },
    "resume": {
        "keywords": [
            "resume", "curriculum vitae", "cv", "work experience", "experience",
            "skills", "education", "summary", "objective", "references", "linkedin",
            "projects", "certifications", "employment history", "profile summary",
            "technical skills", "achievements", "work history", "hobbies",
        ],
        "actions": [
            "Parse resume to structured profile",
            "Summarize candidate",
            "Extract skills",
        ],
    },
    "certificate": {
        "keywords": [
            "certificate", "certifies", "this is to certify", "certification",
            "completion", "has successfully completed", "awarded", "award",
            "course completion", "training program", "merit", "achievement",
            "grade", "credit hours", "authorized signature", "verified by",
            "certificate no", "issued on", "date of issue",
        ],
        "actions": [
            "Verify certificate details",
            "Extract name, course & date",
            "Summarize the certificate",
        ],
    },
    "offer_letter": {
        "keywords": [
            "offer letter", "employment offer", "job offer", "joining date",
            "compensation", "salary", "ctc", "annual ctc", "job title",
            "reporting to", "probation", "notice period", "onboarding",
            "we are pleased to offer",
        ],
        "actions": [
            "Extract offer details",
            "Summarize terms",
            "Check key dates",
        ],
    },
    "letter": {
        "keywords": [
            "dear sir", "dear madam", "to whom it may concern", "yours sincerely",
            "yours faithfully", "regards", "sub:", "subject:", "letter",
            "bonafide", "noc", "experience letter", "leave application",
        ],
        "actions": ["Summarize the letter", "Extract sender & date"],
    },
    "marksheet": {
        "keywords": [
            "marksheet", "mark sheet", "marks obtained", "grade card",
            "transcript", "semester", "cgpa", "gpa", "percentage", "division",
            "roll no", "university", "examination", "result", "credit",
        ],
        "actions": ["Extract scores to Excel", "Summarize performance"],
    },
    "medical_report": {
        "keywords": [
            "blood pressure", "blood test", "hemoglobin", "glucose", "cholesterol",
            "patient", "diagnosis", "prescription", "report date", "specimen",
            "pathology", "x-ray", "mri", "ecg", "lab report", "normal range",
        ],
        "actions": ["Summarize the report", "Extract test values"],
    },
    "report": {
        "keywords": [
            "report", "prepared by", "executive summary", "quarterly", "annual report",
            "findings", "recommendations", "analysis", "department", "submitted by",
            "period covered", "appendix",
        ],
        "actions": ["Summarize the report", "Extract key findings"],
    },
    "contract": {
        "keywords": [
            "agreement", "contract", "clause", "party", "hereby", "indemnify",
            "termination", "confidentiality", "non-compete", "governing law",
            "witnesseth", "effective date", "obligations", "liability",
        ],
        "actions": [
            "Analyze key clauses",
            "Highlight risky terms",
            "Explain in simple language",
            "Compare with another file",
        ],
    },
    "bank_statement": {
        "keywords": [
            "statement", "account no", "account number", "ifsc", "bank",
            "opening balance", "closing balance", "transaction", "withdrawal",
            "deposit", "a/c no", "debit", "credit", "branch",
        ],
        "actions": [
            "Summarize income & expenses",
            "Extract transactions to Excel",
            "Categorize spending",
        ],
    },
    "receipt": {
        "keywords": [
            "receipt", "paid", "payment received", "cash", "bill no",
            "transaction id", "upi", "ref no", "thank you for your purchase",
        ],
        "actions": ["Extract receipt details", "Summarize purchase"],
    },
    "research_paper": {
        "keywords": [
            "abstract", "introduction", "methodology", "conclusion", "references",
            "doi", "arxiv", "experiment", "hypothesis", "literature review",
            "fig. ", "table ", "proceedings", "journal",
        ],
        "actions": ["Summarize the paper", "Extract key findings", "Generate citation"],
    },
    "id_document": {
        "keywords": ["aadhaar", "pan", "passport", "driving license", "voter id", "government of india"],
        "actions": ["Extract identity fields", "Redact sensitive info"],
    },
}


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text).lower()


def detect_document(text: str) -> dict:
    """Classify a document from its text. Returns type, confidence, evidence, actions."""
    norm = _normalize(text[:12000])
    scores: dict[str, int] = {}
    evidence: dict[str, list[str]] = {}
    for dtype, spec in DOC_PATTERNS.items():
        hits = [kw for kw in spec["keywords"] if kw.lower() in norm]
        scores[dtype] = len(hits)
        evidence[dtype] = hits
    total = sum(scores.values())
    best = max(scores, key=scores.get) if total else "document"
    confidence = round(scores[best] / max(total, 1), 2) if total else 0.1
    return {
        "type": best,
        "confidence": confidence if best != "document" else 0.1,
        "evidence": evidence[best][:6] if best in evidence else [],
        "suggested_actions": DOC_PATTERNS.get(best, {}).get("actions", ["Summarize", "Chat with document"]),
    }


async def detect_document_llm(text: str) -> dict | None:
    """LLM-based classification. Returns None when the LLM is unavailable."""
    types = ", ".join(sorted(DOC_PATTERNS.keys()))
    prompt = (
        "You classify documents. Choose exactly one type from this list: "
        f"{types} (plus \"document\" as a last resort).\n"
        "A certificate announces completion or an award: it contains a holder name, "
        "course/title, date, and usually an authorized signature or seal.\n"
        'Respond ONLY with JSON like {"type": "...", "confidence": 0.9, '
        '"evidence": ["short clue from the doc"], "suggested_actions": ["..."]}.\n\n'
        f"DOCUMENT:\n{text[:12000]}"
    )
    data = await extract_json(prompt)
    if not isinstance(data, dict):
        return None
    t = str(data.get("type", "document")).strip().lower().replace(" ", "_")
    if t not in DOC_PATTERNS and t != "document":
        t = "document"
    conf = data.get("confidence")
    confidence = float(conf) if isinstance(conf, (int, float)) and 0 <= float(conf) <= 1 else 0.5
    evidence = [str(x) for x in (data.get("evidence") or [])][:6]
    if t == "document":
        actions = [str(x) for x in (data.get("suggested_actions") or [])] or [
            "Summarize",
            "Chat with document",
        ]
    else:
        actions = [str(x) for x in (data.get("suggested_actions") or [])] or DOC_PATTERNS[t].get(
            "actions", ["Summarize", "Chat with document"]
        )
    return {"type": t, "confidence": confidence, "evidence": evidence, "suggested_actions": actions}


async def detect_pdf(pdf_path: str | Path) -> dict:
    """Detect the type of a PDF. Uses the LLM when available, falls back to heuristics."""
    text = _extract_text(pdf_path)
    if not text.strip():
        raise ValueError("No text found. Try OCR first.")
    try:
        llm = await detect_document_llm(text)
        if llm:
            return llm
    except Exception:
        pass
    return detect_document(text)


# --------------------------------------------------------------------------
# Summarization
# --------------------------------------------------------------------------
_STOP = {
    "the", "and", "for", "with", "this", "that", "are", "was", "were", "from",
    "have", "has", "had", "will", "would", "shall", "should", "their", "there",
    "which", "been", "being", "into", "than", "then", "them", "they", "these",
    "those", "also", "can", "may", "but", "not", "all", "any", "each", "such",
    "per", "via", "etc", "upon", "among", "between", "under", "over",
}


def _extractive_summary(text: str, max_sentences: int = 8) -> list[dict]:
    sentences = re.split(r"(?<=[.!?])\s+", text.replace("\n", " "))
    sentences = [s.strip() for s in sentences if len(s.strip()) > 30]
    if not sentences:
        return []
    words = [w.lower() for s in sentences for w in re.findall(r"\w+", s) if w.lower() not in _STOP and len(w) > 2]
    freq = Counter(words)
    max_f = max(freq.values()) if freq else 1

    def score(s: str) -> float:
        s_words = [w.lower() for w in re.findall(r"\w+", s) if w.lower() not in _STOP]
        return sum(freq.get(w, 0) / max_f for w in set(s_words))

    ranked = sorted(enumerate(sentences), key=lambda x: x[1], reverse=True)
    # keep original order of the top picks
    top = sorted(ranked[:max_sentences])
    return [{"text": sentences[i], "position": i} for i, _ in top]


async def summarize_pdf(pdf_path: str | Path) -> dict:
    pages = pdf_utils.extract_text_pages(pdf_path, max_pages=120)
    text = "\n\n".join(pages)
    if not text.strip():
        return {"summary": "No extractable text found. Try the OCR tool first.", "mode": "none", "source": "text"}

    detection = await detect_pdf(pdf_path)
    prompt = (
        f"Document type: {detection['type']}. Write a clear, structured summary of this "
        f"document (max ~250 words) with sections: Overview, Key Points, Action Items "
        f"(if any). Use simple language.\n\nDOCUMENT:\n{text[:18000]}"
    )
    try:
        summary = await complete(prompt)
        return {"summary": summary.strip(), "mode": "llm", "type": detection["type"], "source": "text"}
    except Exception:
        items = _extractive_summary(text)
        if not items:
            return {
                "summary": "**Overview**\n\nThis document has too little extractable text to summarize. "
                "If it's a scanned PDF, run the OCR tool first.",
                "mode": "extractive",
                "type": detection["type"],
                "source": "text",
            }
        overview = items[:3]
        details = items[3:]
        sections = ["**Overview**", ""]
        sections += [f"- {s['text']}" for s in overview]
        if details:
            sections += ["", "**Key Points**", ""]
            sections += [f"- {s['text']}" for s in details]
        return {
            "summary": "\n".join(sections),
            "mode": "extractive",
            "type": detection["type"],
            "source": "text",
        }


# --------------------------------------------------------------------------
# Structured extraction (LLM-first, regex fallback)
# --------------------------------------------------------------------------
def _extract_text(pdf_path: str | Path) -> str:
    return pdf_utils.extract_all_text(pdf_path, max_pages=30)


def _find(pattern: str, text: str, flags: int = re.IGNORECASE) -> str:
    m = re.search(pattern, text, flags)
    return m.group(1).strip() if m else ""


# Field schema per document type. The LLM fills these; regex fills them offline.
SCHEMAS: dict[str, list[str]] = {
    "invoice": ["invoice_number", "invoice_date", "vendor", "gstin", "total_amount", "currency"],
    "resume": ["name", "email", "phone", "location", "linkedin", "summary", "skills", "experience", "education"],
    "contract": ["parties", "effective_date", "jurisdiction", "payment_terms", "risky_clauses"],
    "bank_statement": ["account", "ifsc", "bank_name", "opening_balance", "closing_balance", "transaction_count"],
    "certificate": ["certificate_title", "recipient", "issuer", "date_issued", "certificate_number", "expiry_date"],
    "receipt": ["receipt_number", "date", "vendor", "total_amount", "payment_method"],
    "research_paper": ["title", "authors", "publication_date", "journal", "doi", "key_findings"],
    "id_document": ["document_type", "full_name", "id_number", "date_of_birth", "address"],
    "offer_letter": ["company", "candidate", "job_title", "joining_date", "ctc", "probation"],
    "letter": ["sender", "recipient", "date", "subject", "body_summary"],
    "marksheet": ["institution", "student_name", "course", "year", "cgpa", "percentage"],
    "medical_report": ["patient_name", "report_date", "test_name", "result", "reference_range"],
    "report": ["title", "author", "date", "department", "summary"],
    "document": ["title", "author", "date", "summary"],
}


def _extract_invoice(text: str) -> dict:
    amount = _find(
        r"(?:total(?:\s+amount)?|amount payable|grand total|invoice total)\s*[:\.]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)",
        text,
    )
    return {
        "fields": {
            "invoice_number": _find(r"(?:invoice\s*(?:no|number|#)?)\s*[:\.#]\s*([A-Za-z0-9][A-Za-z0-9/\-]*)", text) or "—",
            "invoice_date": _find(r"(?:invoice\s*date|date)\s*[:\-]?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})", text) or "—",
            "vendor": _find(r"(?:vendor|seller|supplier|billed by|from)\s*[:\-]?\s*([A-Za-z0-9 &.\-]{3,60})", text) or "—",
            "gstin": _find(r"\b(\d{2}[A-Z]{5}\d{4}[A-Z]\d[Z][A-Z\d])\b", text) or "—",
            "total_amount": amount or "—",
            "currency": "INR" if ("gst" in text.lower() or "rs." in text.lower()) else "—",
        },
    }


def _extract_resume(text: str) -> dict:
    email = _find(r"([\w.\-+]+@[\w\-]+\.[\w.\-]+)", text)
    phone = _find(r"((?:\+91[\s\-]?)?[6-9]\d{9})", text) or _find(r"(\(?\d{3}\)?[\s\-.]?\d{3}[\s\-.]?\d{4})", text)
    return {
        "fields": {
            "name": _find(r"^([A-Z][a-zA-Z]+(?:[ \t][A-Z][a-zA-Z]+){1,3})", text.strip()) or "—",
            "email": email or "—",
            "phone": phone or "—",
        },
    }


def _extract_certificate(text: str) -> dict:
    return {
        "fields": {
            "certificate_title": _find(r"([A-Za-z ]{3,40}(?:certificate|certification))", text) or "—",
            "recipient": _find(r"(?:this certifies that|certifies that|awarded to)\s+([A-Z][a-zA-Z ]{2,60})", text) or "—",
            "date_issued": _find(r"(?:date of issue|issued on|dated)\s*[:\-]?\s*(\d{1,2}[-/]\w+[-/]\d{2,4})", text) or "—",
        },
    }


def _extract_contract(text: str) -> dict:
    return {
        "fields": {
            "parties": _find(r"(?:between)\s+([A-Za-z0-9 &.\-]{3,80})\s+(?:and)", text) or "—",
            "effective_date": _find(r"(?:effective date|dated)\s*[:\-]?\s*(\d{1,2}[-/]\w+[-/]\d{2,4})", text) or "—",
        },
        "risky_clauses": [
            c for c in ["non-compete", "confidentiality", "indemnification", "termination", "exclusivity"]
            if c in text.lower()
        ],
    }


def _extract_bank(text: str) -> dict:
    return {
        "fields": {
            "account": _find(r"(?:account\s*(?:no|number)?)\s*[:\-]?\s*([\dX*]{6,20})", text) or "—",
            "ifsc": _find(r"\b([A-Z]{4}0[A-Z0-9]{6})\b", text) or "—",
            "opening_balance": _find(r"(?:opening balance)\s*[:\-]?\s*([\d,]+(?:\.\d+)?)", text) or "—",
            "closing_balance": _find(r"(?:closing balance)\s*[:\-]?\s*([\d,]+(?:\.\d+)?)", text) or "—",
        },
    }


async def _llm_extract_fields(text: str, dtype: str, fields: dict[str, str]) -> dict[str, str]:
    schema = ", ".join(fields)
    prompt = (
        f"Document type: {dtype}. Extract these fields from the document as a JSON object: {schema}.\n"
        "Use exact values found in the text. Only include fields that are actually present; omit unknowns.\n"
        'Multi-value fields like "skills" and "risky_clauses" must be comma-separated strings.\n'
        "Respond ONLY with JSON.\n\nDOCUMENT:\n" + text[:12000]
    )
    data = await extract_json(prompt)
    if isinstance(data, dict):
        for k, v in data.items():
            if v and k in fields:
                fields[k] = str(v)
    return fields


async def extract_structured(pdf_path: str | Path, doc_type: str | None = None) -> dict:
    text = _extract_text(pdf_path)
    if not text.strip():
        return {"error": "No extractable text found. Try OCR first."}
    detection = await detect_pdf(pdf_path) if not doc_type else {"type": doc_type}
    dtype = detection["type"]

    fields: dict[str, str] = {k: "—" for k in SCHEMAS.get(dtype, SCHEMAS["document"])}
    extra: dict[str, list] = {}

    # regex fast path (offline fallback)
    regex = {
        "invoice": _extract_invoice,
        "resume": _extract_resume,
        "certificate": _extract_certificate,
        "contract": _extract_contract,
        "bank_statement": _extract_bank,
    }.get(dtype)
    if regex:
        r = regex(text)
        for k, v in r.get("fields", {}).items():
            if v and v != "—":
                fields[k] = v
        if "risky_clauses" in r:
            extra["risky_clauses"] = r["risky_clauses"]

    # LLM enhancement — fills missing fields and any type
    try:
        await _llm_extract_fields(text, dtype, fields)
    except Exception:
        pass

    result: dict = {"type": dtype, "fields": fields, "detected_type": dtype}
    for list_key in ("skills", "risky_clauses"):
        raw = fields.get(list_key, "—")
        if raw != "—":
            items = [s.strip() for s in raw.split(",") if s.strip()]
            if items:
                extra.setdefault(list_key, []).extend(x for x in items if x not in extra.get(list_key, []))
            fields.pop(list_key, None)
    if extra:
        result.update(extra)
    return result


# --------------------------------------------------------------------------
# Chat with citations (RAG-lite)
# --------------------------------------------------------------------------
def _tokenize(text: str) -> list[str]:
    return [w.lower() for w in re.findall(r"\w+", text) if len(w) > 2 and w.lower() not in _STOP]


def _build_index(pages: list[str]) -> list[dict]:
    docs: list[dict] = []
    for i, text in enumerate(pages, start=1):
        if not text.strip():
            continue
        tokens = _tokenize(text)
        tf = Counter(tokens)
        docs.append(
            {
                "page": i,
                "text": text,
                "tokens": set(tf),
                "tf": tf,
                "length": len(tokens),
            }
        )
    return docs


def _bm25(query_tokens: list[str], docs: list[dict], k1: float = 1.5, b: float = 0.75) -> list[dict]:
    n = len(docs)
    avg_len = sum(d["length"] for d in docs) / max(n, 1)
    df = Counter()
    for d in docs:
        for t in set(query_tokens):
            if t in d["tokens"]:
                df[t] += 1
    results: list[dict] = []
    for d in docs:
        score = 0.0
        for t in set(query_tokens):
            tf = d["tf"].get(t, 0)
            if tf == 0:
                continue
            idf = math.log(1 + (n - df[t] + 0.5) / (df[t] + 0.5))
            denom = tf + k1 * (1 - b + b * d["length"] / avg_len)
            score += idf * (tf * (k1 + 1)) / denom
        if score > 0:
            results.append({"page": d["page"], "score": score, "text": d["text"]})
    results.sort(key=lambda r: r["score"], reverse=True)
    return results


def _snippet(text: str, query_tokens: list[str], width: int = 320) -> str:
    text = re.sub(r"\s+", " ", text)
    words = text.split(" ")
    lower_words = [w.lower() for w in words]
    best = 0
    best_score = -1
    for i in range(len(words)):
        s = sum(1 for t in set(query_tokens) if t in lower_words[i : i + width])
        if s > best_score:
            best_score = s
            best = i
    if best_score <= 0:
        return text[:width]
    start = max(0, best)
    frag = " ".join(words[start : start + width])
    return ("… " if start > 0 else "") + frag + (" …" if start + width < len(words) else "")


async def chat_with_documents(
    pdf_paths: list[str | Path],
    question: str,
    top_k: int = 4,
) -> dict:
    """Retrieve the most relevant passages (BM25) and answer with page citations."""
    index: list[dict] = []
    sources: list[dict] = []
    for pno, p in enumerate(pdf_paths):
        pages = pdf_utils.extract_text_pages(p)
        for pg in _build_index(pages):
            pg["file"] = Path(p).name
            pg["file_id"] = pno
            index.append(pg)
        sources.append({"file_id": pno, "name": Path(p).name, "pages": len(pages)})

    if not index:
        return {"answer": "No text found in the documents — try the OCR tool first.", "citations": []}

    q_tokens = _tokenize(question)
    if not q_tokens:
        q_tokens = _tokenize("summary overview")

    hits = _bm25(q_tokens, index)
    if not hits:
        hits = [{"page": 1, "score": 0, "text": index[0]["text"], "file": index[0]["file"], "file_id": index[0]["file_id"]}]

    citations: list[dict] = []
    context_blocks: list[str] = []
    for i, h in enumerate(hits[:top_k], start=1):
        snip = _snippet(h["text"], q_tokens)
        citations.append(
            {
                "file": h.get("file", "document"),
                "file_id": h.get("file_id", 0),
                "page": h["page"],
                "snippet": snip,
                "score": round(h["score"], 3),
            }
        )
        context_blocks.append(f"[{i}] ({h.get('file', 'document')}, page {h['page']})\n{snip}")

    context = "\n\n".join(context_blocks)
    prompt = (
        f"Answer the question using ONLY the numbered context blocks below. "
        f"Cite the source right after a statement by writing [N] where N is the "
        f"context block number, e.g. \"Python, React and SQL are listed [1].\"\n"
        "Answer with a short direct response first, then bullet points with details.\n\n"
        f"QUESTION: {question}\n\nCONTEXT:\n{context}"
    )
    try:
        answer = (await complete(prompt)).strip()
        mode = "llm"
    except Exception:
        answer = (
            "⚠ No AI provider key configured — showing the most relevant passages "
            "from the document instead.\n\n" + "\n\n".join(c["snippet"] for c in citations)
        )
        mode = "retrieval"
    return {
        "answer": answer,
        "citations": citations,
        "mode": mode,
        "sources": sources,
    }
