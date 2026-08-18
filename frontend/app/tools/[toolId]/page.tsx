import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Workspace from "@/components/workspace/Workspace";
import { TOOLS } from "@/lib/tools";
import type { ToolId } from "@/lib/types";

// prerender every tool page like iLovePDF (one URL per tool)
export function generateStaticParams() {
  return TOOLS.map((t) => ({ toolId: t.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ toolId: string }>;
}): Promise<Metadata> {
  const { toolId } = await params;
  const tool = TOOLS.find((t) => t.id === toolId);
  if (!tool) return { title: "Tool not found — AI Document Studio" };
  return {
    title: `${tool.name} — AI Document Studio`,
    description: `${tool.description}. Free, privacy-first and processed in your browser.`,
  };
}

export default async function ToolPage({
  params,
}: {
  params: Promise<{ toolId: string }>;
}) {
  const { toolId } = await params;
  const tool = TOOLS.find((t) => t.id === toolId);
  if (!tool) notFound();
  return <Workspace initialToolId={toolId as ToolId} />;
}
