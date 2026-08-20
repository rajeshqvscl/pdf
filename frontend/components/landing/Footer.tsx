import Link from "next/link";

export default function Footer() {
  return (
    <footer className="border-t border-white/5 py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-cyan-400 text-[10px] font-black text-white">D</div>
          <span>AI Document Studio — the operating system for documents.</span>
        </div>
        <div className="flex items-center gap-5">
          <Link href="/privacy" className="transition hover:text-slate-300">Privacy</Link>
          <Link href="/terms" className="transition hover:text-slate-300">Terms</Link>
          <Link href="/disclaimer" className="transition hover:text-slate-300">Disclaimer</Link>
        </div>
      </div>
    </footer>
  );
}
