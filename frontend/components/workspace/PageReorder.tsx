"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  File as FileIcon,
  GripVertical,
  ListOrdered,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadPdfDoc, renderPage } from "@/lib/clientPdf";

/** Check if a file is an image by mime type or extension */
function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return ["png", "jpg", "jpeg", "webp", "bmp", "gif", "svg"].includes(ext);
}

export interface OrderItem {
  /** StudioFile id of the source file */
  fileId: string;
  /** 0-based page index inside the source file */
  page: number;
}

interface Props {
  files: { id: string; file: File }[];
  onChange: (items: OrderItem[]) => void;
}

const keyOf = (it: OrderItem) => `${it.fileId}:${it.page}`;

export default function PageReorder({ files, onChange }: Props) {
  const docCache = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const imageUrlCache = useRef<Map<string, string>>(new Map()); // for image thumbnails
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const itemsRef = useRef<OrderItem[]>([]);

  const [items, setItems] = useState<OrderItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  const commit = useCallback((next: OrderItem[]) => {
    itemsRef.current = next;
    setItems(next);
    onChangeRef.current(next);
  }, []);

  // (Re)load page counts whenever the file list changes, keeping the user's
  // arrangement for files that remain and appending any new files' pages at
  // the end.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const cache = docCache.current;
      const imgCache = imageUrlCache.current;
      const ids = files.map((f) => f.id);
      const nextCounts: Record<string, number> = {};
      for (const f of files) {
        if (isImageFile(f.file)) {
          // Images are treated as single pages
          nextCounts[f.id] = 1;
          // Create object URL for thumbnail if not cached
          if (!imgCache.has(f.id)) {
            const url = URL.createObjectURL(f.file);
            imgCache.set(f.id, url);
          }
          continue;
        }
        let doc = cache.get(f.id);
        if (!doc) {
          try {
            doc = await loadPdfDoc(await f.file.arrayBuffer());
            cache.set(f.id, doc);
          } catch {
            continue; // unreadable file -> skipped from the order
          }
        }
        nextCounts[f.id] = doc.numPages;
      }
      if (cancelled) return;
      setCounts(nextCounts);

      const kept = itemsRef.current.filter((it) => ids.includes(it.fileId));
      const keptIds = new Set(kept.map((it) => it.fileId));
      const next: OrderItem[] = [...kept];
      for (const f of files) {
        if (keptIds.has(f.id)) continue;
        for (let i = 0; i < (nextCounts[f.id] ?? 0); i++) {
          next.push({ fileId: f.id, page: i });
        }
      }
      // free pdf.js docs of files that were removed
      for (const [key, doc] of cache) {
        if (!ids.includes(key)) {
          doc.destroy();
          cache.delete(key);
        }
      }
      // free image URLs of files that were removed
      for (const [key, url] of imgCache) {
        if (!ids.includes(key)) {
          URL.revokeObjectURL(url);
          imgCache.delete(key);
        }
      }

      itemsRef.current = next;
      setItems(next);
      setLoading(false);
      onChangeRef.current(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [files]);

  // Free cached pdf.js documents and image URLs on unmount.
  useEffect(
    () => () => {
      docCache.current.forEach((d) => d.destroy());
      docCache.current.clear();
      imageUrlCache.current.forEach((url) => URL.revokeObjectURL(url));
      imageUrlCache.current.clear();
    },
    [],
  );

  const reset = () => {
    const natural: OrderItem[] = [];
    for (const f of files) {
      for (let i = 0; i < (counts[f.id] ?? 0); i++) {
        natural.push({ fileId: f.id, page: i });
      }
    }
    commit(natural);
  };

  const move = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[index], next[j]] = [next[j], next[index]];
    commit(next);
  };

  const removeAt = (index: number) => {
    commit(items.filter((_, i) => i !== index));
  };

  const handleDropOn = (targetKey: string) => {
    if (!dragKey || dragKey === targetKey) {
      setDragKey(null);
      setOverKey(null);
      return;
    }
    const next = items.filter((it) => keyOf(it) !== dragKey);
    const dragged = items.find((it) => keyOf(it) === dragKey)!;
    const idx = next.findIndex((it) => keyOf(it) === targetKey);
    next.splice(idx < 0 ? next.length : idx, 0, dragged);
    commit(next);
    setDragKey(null);
    setOverKey(null);
  };

  const handleDropEnd = () => {
    if (!dragKey) return;
    const next = items.filter((it) => keyOf(it) !== dragKey);
    const dragged = items.find((it) => keyOf(it) === dragKey)!;
    next.push(dragged);
    commit(next);
    setDragKey(null);
    setOverKey(null);
  };

  const fileById = (id: string) => files.find((f) => f.id === id);

  return (
    <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
            <ListOrdered className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">Reorder pages</p>
            <p className="text-[10px] text-slate-500">
              Drag rows or use arrows · remove pages you don't need
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium text-slate-400">
              {items.length} page{items.length === 1 ? "" : "s"}
            </span>
          )}
          <button
            onClick={reset}
            disabled={items.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/10 disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading pages…
        </div>
      ) : (
        <ul className="space-y-1.5" onDragOver={(e) => e.preventDefault()} onDrop={handleDropEnd}>
          {items.map((it, i) => {
            const src = fileById(it.fileId);
            const key = keyOf(it);
            const total = counts[it.fileId] ?? 0;
            const dragging = dragKey === key;
            const over = overKey === key;
            return (
              <li
                key={key}
                draggable
                onDragStart={(e) => {
                  setDragKey(key);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", key);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragKey && dragKey !== key) setOverKey(key);
                }}
                onDrop={(e) => {
                  e.stopPropagation();
                  handleDropOn(key);
                }}
                onDragEnd={() => {
                  setDragKey(null);
                  setOverKey(null);
                }}
                className={`flex cursor-grab items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                  dragging
                    ? "border-indigo-400/60 bg-indigo-500/10 opacity-60"
                    : over
                      ? "border-indigo-400/60 bg-indigo-500/10"
                      : "border-white/5 bg-white/[0.03] hover:border-white/15"
                }`}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/5 text-[10px] font-semibold text-slate-400">
                  {i + 1}
                </span>
                <PageThumb
                  doc={docCache.current.get(it.fileId) ?? null}
                  page={it.page}
                  imageUrl={imageUrlCache.current.get(it.fileId)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-200">
                    {src?.file.name ?? "file"}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Page {it.page + 1} of {total || "?"}
                  </p>
                </div>
                <GripVertical className="h-4 w-4 shrink-0 text-slate-600" />
                <div className="flex shrink-0 items-center gap-0.5">
                  <IconBtn label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp className="h-3.5 w-3.5" />
                  </IconBtn>
                  <IconBtn
                    label="Move down"
                    disabled={i === items.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </IconBtn>
                  <IconBtn label="Remove page" danger onClick={() => removeAt(i)}>
                    <X className="h-3.5 w-3.5" />
                  </IconBtn>
                </div>
              </li>
            );
          })}
          {items.length === 0 && !loading && (
            <li className="py-4 text-center text-xs text-slate-500">No readable pages found.</li>
          )}
        </ul>
      )}
    </section>
  );
}

function IconBtn({
  label,
  disabled,
  danger,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`rounded-md p-1.5 transition disabled:cursor-not-allowed disabled:opacity-30 ${
        danger
          ? "text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
          : "text-slate-400 hover:bg-white/10 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}

function PageThumb({ doc, page, imageUrl }: { doc: PDFDocumentProxy | null; page: number; imageUrl?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  // Handle image files - show as thumbnail directly
  useEffect(() => {
    if (!imageUrl || !canvasRef.current) return;
    const el = canvasRef.current;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !el.isConnected) return;
      const ctx = el.getContext("2d");
      if (!ctx) return;
      const scale = Math.min(36 / img.width, 48 / img.height);
      el.width = Math.floor(img.width * scale);
      el.height = Math.floor(img.height * scale);
      ctx.drawImage(img, 0, 0, el.width, el.height);
      setReady(true);
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  // Handle PDF files - render page
  useEffect(() => {
    if (!doc || imageUrl) return;
    const el = canvasRef.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      async (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        io.disconnect();
        try {
          const p = await doc.getPage(page + 1);
          if (cancelled || !el.isConnected) return;
          await renderPage(p, el, 0.3);
          setReady(true);
        } catch {
          /* thumbnail is not critical */
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [doc, page, imageUrl]);

  return (
    <div className="flex h-12 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-white/[0.04]">
      <canvas ref={canvasRef} className={ready ? "max-h-full max-w-full" : "hidden"} />
      {!ready &&
        (doc || imageUrl ? (
          <Loader2 className="h-3 w-3 animate-spin text-slate-600" />
        ) : (
          <FileIcon className="h-3.5 w-3.5 text-slate-600" />
        ))}
    </div>
  );
}
