import { z } from "zod";
import { decode } from "entities";

export interface MermaidRenderResult {
  svg: string | null;
  error: string | null;
}

export type MermaidSpec = z.infer<typeof renderMermaidSchema>;

export const renderMermaidSchema = z.object({
  title: z
    .string()
    .min(1)
    .max(80)
    .describe("Short diagram title. Use sentence case, not a filename."),
  code: z
    .string()
    .min(1)
    .max(12_000)
    .describe(
      "Raw Mermaid source only. Do not wrap in markdown fences. Keep diagrams compact: short labels, shallow subgraphs, and no theme/init directives.",
    ),
  caption: z
    .string()
    .max(240)
    .optional()
    .describe(
      "Optional one-sentence caption. Put explanatory prose in your normal assistant response, not here.",
    ),
});

function readThemeColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function getMermaidThemeVariables() {
  return {
    primaryColor: readThemeColor("--color-background"),
    primaryTextColor: readThemeColor("--color-foreground"),
    primaryBorderColor: readThemeColor("--color-border-strong"),
    lineColor: readThemeColor("--color-foreground"),
    secondaryColor: readThemeColor("--color-muted"),
    tertiaryColor: readThemeColor("--color-background"),
  };
}

export function stripMermaidFences(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/^\uFEFF/, "")
    .replace(/^```mermaid\s*\n?/i, "")
    .replace(/\n?```\s*$/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}

export function normalizeMermaidCode(raw: string): string {
  return decode(stripMermaidFences(raw));
}

export async function renderMermaidCode(raw: string): Promise<MermaidRenderResult> {
  const code = normalizeMermaidCode(raw);
  if (!code) return { svg: null, error: "Diagram code is empty." };
  try {
    const { default: mermaid } = await import("mermaid");
    const { svg } = await mermaid.render(`mermaid-${crypto.randomUUID()}`, code, {
      config: {
        securityLevel: "strict",
        theme: "base",
        themeVariables: getMermaidThemeVariables(),
      },
    });
    return { svg, error: null };
  } catch (error) {
    return { svg: null, error: error instanceof Error ? error.message : String(error) };
  }
}
