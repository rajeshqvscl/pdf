import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "AI Document Studio — Upload anything. AI does the rest.",
  description:
    "Universal document conversion, OCR, AI summaries, chat with citations and structured extraction — all in one privacy-first platform.",
  icons: {
    icon: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} antialiased`}>
        {/* live wallpaper — fixed aurora orbs drifting behind every page */}
        <div className="live-wallpaper" aria-hidden>
          <div className="orb orb-a" />
          <div className="orb orb-b" />
          <div className="orb orb-c" />
          <div className="orb orb-d" />
        </div>
        {children}
      </body>
    </html>
  );
}
