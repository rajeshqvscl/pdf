import Link from "next/link";

export default function Footer() {
  return (
    <footer className="border-t border-edge py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-muted sm:flex-row">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-cyan-400 text-[10px] font-black text-white">Q</div>
          <span>QV Convertly — the operating system for documents.</span>
        </div>
        <div className="flex items-center gap-5">
          <Link href="/privacy" className="transition hover:text-primary-soft">Privacy</Link>
          <Link href="/terms" className="transition hover:text-primary-soft">Terms</Link>
          <Link href="/disclaimer" className="transition hover:text-primary-soft">Disclaimer</Link>
        </div>
      </div>
    </footer>
  );
}
