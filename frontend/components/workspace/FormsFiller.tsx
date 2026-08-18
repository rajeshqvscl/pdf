"use client";

import { useCallback, useEffect, useState } from "react";
import { PDFDocument, PDFTextField, PDFCheckBox, PDFRadioGroup, PDFDropdown } from "pdf-lib";
import { Download, FileCheck2, Loader2 } from "lucide-react";
import { blobFromBytes, downloadBlob } from "@/lib/api";

type FieldInfo = {
  name: string;
  kind: "text" | "checkbox" | "radio" | "dropdown" | "other";
  value: string;
  options?: string[];
};

export default function FormsFiller({ file }: { file: File }) {
  const [fields, setFields] = useState<FieldInfo[] | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [flatten, setFlatten] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [docBytes, setDocBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const form = doc.getForm();
        const list: FieldInfo[] = form.getFields().map((f) => {
          const name = f.getName() || "(unnamed field)";
          const v: FieldInfo = { name, kind: "other", value: "" };
          try {
            if (f instanceof PDFTextField) v.kind = "text";
            else if (f instanceof PDFCheckBox) v.kind = "checkbox";
            else if (f instanceof PDFRadioGroup) v.kind = "radio";
            else if (f instanceof PDFDropdown) v.kind = "dropdown";
            if (f instanceof PDFTextField) v.value = f.getText() ?? "";
            else if (f instanceof PDFCheckBox) v.value = f.isChecked() ? "1" : "0";
            else if (f instanceof PDFRadioGroup) v.value = f.getSelected() ?? "";
            else if (f instanceof PDFDropdown) v.value = f.getSelected()[0] ?? "";
            if (f instanceof PDFRadioGroup) v.options = f.getOptions();
            if (f instanceof PDFDropdown) v.options = f.getOptions();
          } catch {
            /* unsupported field type — keep 'other' */
          }
          return v;
        });
        if (cancelled) return;
        setDocBytes(bytes);
        setFields(list);
        setValues(Object.fromEntries(list.map((f) => [f.name, f.value])));
      } catch {
        if (!cancelled) setErr("Could not read this PDF — it may be corrupt or encrypted.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file]);

  const onDownload = useCallback(async () => {
    if (!docBytes) return;
    setBusy(true);
    setErr(null);
    try {
      const doc = await PDFDocument.load(docBytes, { ignoreEncryption: true });
      const form = doc.getForm();
      for (const f of form.getFields()) {
        const name = f.getName();
        const val = values[name];
        if (val === undefined) continue;
        try {
          if (f instanceof PDFTextField) f.setText(val);
          else if (f instanceof PDFCheckBox) {
            if (val === "1") f.check();
            else f.uncheck();
          } else if (f instanceof PDFRadioGroup || f instanceof PDFDropdown) {
            const opts = f.getOptions() ?? [];
            if (opts.includes(val)) f.select(val);
          }
        } catch {
          /* skip fields we can't fill */
        }
      }
      if (flatten) doc.getForm().flatten();
      const bytes = await doc.save();
      downloadBlob(blobFromBytes(bytes, "application/pdf"), file.name.replace(/\.\w+$/, "") + "-filled.pdf");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not fill this form.");
    } finally {
      setBusy(false);
    }
  }, [docBytes, values, flatten, file.name]);

  if (err) {
    return <p className="mt-4 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</p>;
  }
  if (!fields) {
    return (
      <div className="mt-4 flex items-center gap-2 text-xs text-slate-400">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Detecting form fields…
      </div>
    );
  }
  if (fields.length === 0) {
    return (
      <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-slate-300">
        <FileCheck2 className="mr-1.5 inline h-3.5 w-3.5 text-indigo-300" />
        No interactive form fields found in this PDF.
      </p>
    );
  }

  const inputCls =
    "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-200 focus:border-indigo-400/60 focus:outline-none";

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-300">
          {fields.length} field{fields.length > 1 ? "s" : ""} found
        </span>
        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-400">
          <input
            type="checkbox"
            checked={flatten}
            onChange={(e) => setFlatten(e.target.checked)}
            className="accent-indigo-500"
          />
          Flatten (lock fields)
        </label>
      </div>

      <div className="max-h-72 space-y-2.5 overflow-auto pr-1">
        {fields.map((f) => (
          <div key={f.name}>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">{f.name}</label>
            {f.kind === "checkbox" ? (
              <div className="flex items-center gap-2">
                {["0", "1"].map((v) => (
                  <button
                    key={v}
                    onClick={() => setValues((p) => ({ ...p, [f.name]: v }))}
                    className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                      (values[f.name] ?? "0") === v
                        ? "border-indigo-400/60 bg-indigo-500/15 text-indigo-200"
                        : "border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    {v === "1" ? "Checked" : "Unchecked"}
                  </button>
                ))}
              </div>
            ) : f.kind === "dropdown" || f.kind === "radio" ? (
              <select
                value={values[f.name] ?? ""}
                onChange={(e) => setValues((p) => ({ ...p, [f.name]: e.target.value }))}
                className={inputCls}
              >
                <option value="">— select —</option>
                {(f.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={values[f.name] ?? ""}
                onChange={(e) => setValues((p) => ({ ...p, [f.name]: e.target.value }))}
                placeholder={f.kind === "other" ? "Signature / unsupported field" : "Type here…"}
                disabled={f.kind === "other"}
                className={inputCls}
              />
            )}
          </div>
        ))}
      </div>

      <button
        onClick={onDownload}
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
        Download filled PDF
      </button>
    </div>
  );
}
