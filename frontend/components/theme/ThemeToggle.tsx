"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useTheme } from "./ThemeProvider";

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  // Render neutral until the client theme is known to avoid hydration mismatch.
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Light mode" : "Dark mode"}
      className="glass fixed bottom-5 right-5 z-50 flex h-11 w-11 items-center justify-center rounded-full text-primary shadow-lg transition-transform hover:scale-110"
    >
      {mounted && theme === "dark" ? (
        <Sun className="h-5 w-5 text-glow-400" />
      ) : (
        <Moon className="h-5 w-5 text-accent-400" />
      )}
    </button>
  );
}