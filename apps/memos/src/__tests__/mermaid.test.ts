import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { normalizeMermaidCode, renderMermaidCode } from "#lib/visual/mermaid.ts";

const COLORS = new Map([
  ["--color-background", " #fffaf0 "],
  ["--color-foreground", "#222222"],
  ["--color-border-strong", "#998877"],
  ["--color-muted", "#eeeeee"],
]);

beforeEach(() => {
  vi.stubGlobal("document", { documentElement: {} });
  vi.stubGlobal("getComputedStyle", () => ({
    getPropertyValue: (name: string) => COLORS.get(name),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("a diagram is drawn in the colors of the page", async () => {
  const { svg, error } = await renderMermaidCode("flowchart LR\n  A[Harbour] --> B[Castle]");
  expect(error).toBeNull();
  expect(svg).toContain("Harbour");
  expect(svg).toContain("#fffaf0");
});

test("broken and empty diagrams explain themselves", async () => {
  const broken = await renderMermaidCode("flowchart LR\n  A[Harbour --> ");
  expect(broken.svg).toBeNull();
  expect(broken.error).toMatch(/\S/);
  expect(await renderMermaidCode("```mermaid\n```")).toEqual({
    svg: null,
    error: "Diagram code is empty.",
  });
});

test("fences, comments and entities are removed from the source", () => {
  expect(
    normalizeMermaidCode("```mermaid\r\nflowchart LR\r\n<!-- draft -->A --&gt; B\r\n```"),
  ).toBe("flowchart LR\nA --> B");
});
