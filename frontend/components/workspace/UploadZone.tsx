"use client";

import { useCallback, useRef, useState } from "react";
import { UploadCloud, X, File as FileIcon, Cpu, Globe } from "lucide-react";

export interface StudioFile {
  id: string;
  file: File;
}

interface Props {
  files: StudioFile[];
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  accept: string;
  multiple: boolean;
  /** whether this tool runs fully in the browser (shows a privacy hint) */
  clientSide?: boolean;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UploadZone({ files, onAdd, onRemove, accept, multiple, clientSide }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = useCallback(
    (list: FileList | null) => {
      if (!list) return;
      const arr = Array.from(list);
      onAdd(multiple ? arr : arr.slice(0, 1));
    },
    [onAdd, multiple],
  );

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
          dragging
            ? "border-indigo-400 bg-indigo-500/10"
            : "border-white/10 bg-white/[0.02] hover:border-indigo-400/50 hover:bg-indigo-500/5"
        }`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/25 to-cyan-400/20 text-indigo-300 transition group-hover:scale-110">
          <UploadCloud className="h-6 w-6" />
        </div>
        <div>
          <p className="text-sm font-medium text-slate-200">
            Drop your {multiple ? "files" : "file"} here
          </p>
          <p className="mt-1 text-xs text-slate-500">
            or <span className="text-indigo-300 underline underline-offset-2">browse</span> — drag &amp; drop works too
          </p>
        </div>
        {clientSide && (
          <span className="flex items-center gap-1.5 rounded-full border border-cyan-400/20 bg-cyan-400/5 px-3 py-1 text-[11px] font-medium text-cyan-300/90">
            <Cpu className="h-3 w-3" />
            Processed in your browser — nothing is uploaded
          </span>
        )}
        {clientSide === false && (
          <span className="flex items-center gap-1.5 rounded-full border border-slate-500/25 bg-slate-500/10 px-3 py-1 text-[11px] font-medium text-slate-400">
            <Globe className="h-3 w-3" />
            Encrypted server processing
          </span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {files.length > 0 && (
        <ul className="mt-4 space-y-2">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3.5 py-2.5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300">
                <FileIcon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-slate-200">{f.file.name}</p>
                <p className="text-[11px] text-slate-500">{formatSize(f.file.size)}</p>
              </div>
              <button
                onClick={() => onRemove(f.id)}
                className="rounded-md p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                aria-label="Remove file"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
