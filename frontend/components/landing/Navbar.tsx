import Link from "next/link";
import ToolsDropdown from "./ToolsDropdown";

export default function Navbar() {
  return (
    <header className="fixed top-0 z-50 w-full border-b border-edge bg-canvas/70 backdrop-blur-xl">
      <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        {/* left — brand */}
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-400 text-sm font-black text-white">
            Q
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-primary">
            QV Convertly
          </span>
        </Link>

        {/* center — tools / AI / pricing, truly centered regardless of side widths */}
        <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-2 text-sm text-muted md:flex">
          <ToolsDropdown />
          <Link
            href="/#ai"
            className="rounded-full px-3.5 py-1.5 transition hover:bg-surface-2 hover:text-primary"
          >
            AI
          </Link>
          <Link href="/pricing" className="rounded-full px-3.5 py-1.5 transition hover:bg-surface-2 hover:text-primary">
            Pricing
          </Link>
        </nav>

        {/* right — auth buttons */}
        <div className="flex items-center gap-2">
          <Link
            href="/pricing"
            className="rounded-full border border-edge px-4 py-2 text-sm font-medium text-primary-soft transition hover:border-indigo-400/50 hover:text-primary"
          >
            Login
          </Link>
          <Link
            href="/tools/merge"
            className="rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-indigo-500/25 transition hover:shadow-indigo-500/50"
          >
            Sign up
          </Link>
        </div>
      </div>
    </header>
  );
}
