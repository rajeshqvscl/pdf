"use client";

import { Fragment, type ReactNode } from "react";

/** Inline tokens: **bold**, *italic*, `code`, [text](url), [N] citations. Input is already HTML-escaped. */
function renderInline(raw: string, keyBase: string, cites: boolean): ReactNode[] {
  const parts = raw.split(
    /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\[\d+\])/g,
  );
  return parts.map((p, i) => {
    const key = `${keyBase}-${i}`;
    if (p.startsWith("**") && p.endsWith("**"))
      return (
        <strong key={key} className="font-semibold text-primary-soft">
          {p.slice(2, -2)}
        </strong>
      );
    if (p.startsWith("*") && p.endsWith("*"))
      return (
        <em key={key} className="italic">
          {p.slice(1, -1)}
        </em>
      );
    if (p.startsWith("`") && p.endsWith("`"))
      return (
        <code
          key={key}
          className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em] text-cyan-200"
        >
          {p.slice(1, -1)}
        </code>
      );
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(p);
    if (link)
      return (
        <a
          key={key}
          href={link[2]}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
        >
          {link[1]}
        </a>
      );
    const cite = /^\[(\d+)\]$/.exec(p);
    if (cite && cites)
      return (
        <sup
          key={key}
          className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-500/30 px-1 align-middle text-[10px] font-semibold text-indigo-200"
        >
          {cite[1]}
        </sup>
      );
    return <Fragment key={key}>{p}</Fragment>;
  });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Lightweight markdown renderer (headings, bold, italics, code, links, lists, paragraphs). */
export default function Markdown({
  text,
  className,
  cites = false,
}: {
  text: string;
  className?: string;
  /** Render [N] inline tokens as citation chips. */
  cites?: boolean;
}) {
  const lines = escapeHtml(text.replace(/\r\n/g, "\n")).split("\n");
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let key = 0;

  const flushList = () => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`ul-${key++}`} className="my-1.5 list-disc space-y-1 pl-5 marker:text-indigo-400">
        {list.map((item, i) => (
          <li key={i}>{renderInline(item, `li-${key}-${i}`, cites)}</li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const line of lines) {
    const t = line.trim();
    if (/^#{1,4}\s/.test(t)) {
      flushList();
      const lvl = t.match(/^#{1,4}/)![0].length;
      const content = t.replace(/^#{1,4}\s/, "");
      const cls =
        lvl <= 2
          ? "mb-1 mt-2 text-sm font-semibold uppercase tracking-wide text-indigo-300"
          : "mb-1 mt-2 text-[13px] font-semibold text-primary-soft";
      const Tag = lvl <= 2 ? "h4" : "h5";
      blocks.push(
        <Tag key={`h-${key++}`} className={cls}>
          {renderInline(content, `h-${key}`, cites)}
        </Tag>,
      );
    } else if (/^[-*•]\s/.test(t)) {
      list.push(t.replace(/^[-*•]\s/, ""));
    } else if (/^\d+\.\s/.test(t)) {
      flushList();
      blocks.push(
        <ol key={`ol-${key++}`} className="my-1.5 list-decimal space-y-1 pl-5 marker:text-indigo-400">
          {t.split(/(?=\d+\.\s)/).map((item, i) => {
            const clean = item.replace(/^\d+\.\s/, "").trim();
            if (!clean) return null;
            return <li key={i}>{renderInline(clean, `ol-${key}-${i}`, cites)}</li>;
          })}
        </ol>,
      );
    } else if (/^\s*$/.test(t)) {
      flushList();
    } else if (/^---+$/.test(t)) {
      flushList();
      blocks.push(<hr key={`hr-${key++}`} className="my-2 border-edge" />);
    } else {
      flushList();
      blocks.push(
        <p key={`p-${key++}`} className="my-1.5 leading-relaxed">
          {renderInline(t, `p-${key}`, cites)}
        </p>,
      );
    }
  }
  flushList();

  return <div className={className}>{blocks}</div>;
}