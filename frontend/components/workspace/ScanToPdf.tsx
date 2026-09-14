"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Download, ImagePlus, Loader2, Video, X } from "lucide-react";
import { imagesToPdf } from "@/lib/clientPdf";
import { blobFromBytes, downloadBlob } from "@/lib/api";

interface Shot {
  id: string;
  blob: Blob;
  url: string;
}

let uid = 0;
const nid = () => `s${Date.now()}-${uid++}`;

export default function ScanToPdf() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [camErr, setCamErr] = useState<string | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = async () => {
    setCamErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOn(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCamErr("Camera not available — allow camera access or add image files instead.");
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const shot: Shot = { id: nid(), blob, url: URL.createObjectURL(blob) };
      setShots((prev) => [...prev, shot]);
    }, "image/png");
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((f) => {
      if (!f.type.startsWith("image/")) return;
      const shot: Shot = { id: nid(), blob: f, url: URL.createObjectURL(f) };
      setShots((prev) => [...prev, shot]);
    });
  };

  const remove = (id: string) => {
    setShots((prev) => {
      const shot = prev.find((s) => s.id === id);
      if (shot) URL.revokeObjectURL(shot.url);
      return prev.filter((s) => s.id !== id);
    });
  };

  const onConvert = async () => {
    if (shots.length === 0) return;
    setBusy(true);
    try {
      const files = shots.map((s) => new File([s.blob], `scan-${s.id}.png`, { type: "image/png" }));
      const bytes = await imagesToPdf(files);
      downloadBlob(blobFromBytes(bytes, "application/pdf"), "scan.pdf");
    } catch {
      /* imagesToPdf errors are unlikely; ignore */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-3">
      {/* camera / upload actions */}
      <div className="flex flex-wrap items-center gap-2">
        {cameraOn ? (
          <button
            onClick={capture}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90"
          >
            <Camera className="h-3.5 w-3.5" /> Capture
          </button>
        ) : (
          <button
            onClick={startCamera}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90"
          >
            <Video className="h-3.5 w-3.5" /> Start camera
          </button>
        )}
        <button
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-1.5 rounded-xl border border-edge px-4 py-2 text-xs font-medium text-primary-soft transition hover:border-indigo-400/50"
        >
          <ImagePlus className="h-3.5 w-3.5" /> Add images
        </button>
        {cameraOn && (
          <button
            onClick={stopCamera}
            className="rounded-xl border border-edge px-3 py-2 text-xs text-muted transition hover:bg-surface-2"
          >
            Stop camera
          </button>
        )}
        <button
          onClick={onConvert}
          disabled={busy || shots.length === 0}
          className="ml-auto flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Convert to PDF ({shots.length})
        </button>
      </div>

      {/* camera preview */}
      {cameraOn && (
        <div className="relative overflow-hidden rounded-2xl border border-edge bg-black/50">
          <video ref={videoRef} playsInline muted className="max-h-[420px] w-full object-contain" />
        </div>
      )}
      {camErr && <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{camErr}</p>}

      {/* captured pages */}
      {shots.length > 0 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {shots.map((s) => (
            <div key={s.id} className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-edge bg-surface-2">
              {/* blob thumbnails can't use next/image (dynamic local URLs) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.url} alt="scan" className="h-full w-full object-cover" />
              <button
                onClick={() => remove(s.id)}
                className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1 text-primary transition hover:bg-rose-500"
                aria-label="Remove"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      {shots.length === 0 && !cameraOn && (
        <p className="rounded-2xl border border-dashed border-edge bg-surface-2 py-10 text-center text-xs text-muted">
          Start the camera to capture pages, or add image files — then convert them all into one PDF.
        </p>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
