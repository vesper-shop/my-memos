import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { buildTree } from "../lib/buildTree";
import { applyTheme } from "../lib/theme";
import { cn } from "../lib/utils";

describe("buildTree", () => {
  it("nests paths into sorted folders with file counts", () => {
    expect(
      buildTree(["notes/b.md", "notes/a.md", "notes/deep/c.md", "readme.md", "notes/a.md", ""], {
        stripExtension: true,
      }),
    ).toEqual([
      {
        name: "notes",
        path: "notes",
        kind: "folder",
        meta: { fileCount: 3 },
        children: [
          {
            name: "deep",
            path: "notes/deep",
            kind: "folder",
            meta: { fileCount: 1 },
            children: [{ name: "c", path: "notes/deep/c.md", kind: "file" }],
          },
          { name: "a", path: "notes/a.md", kind: "file" },
          { name: "b", path: "notes/b.md", kind: "file" },
        ],
      },
      { name: "readme", path: "readme.md", kind: "file" },
    ]);
  });

  it("strips a root prefix and skips folders shadowed by files", () => {
    expect(
      buildTree(["root/a", "root/a/b", "other/c", "root/.env"], { rootPrefix: "root" }),
    ).toEqual([
      { name: ".env", path: ".env", kind: "file" },
      { name: "a", path: "a", kind: "file" },
    ]);
    expect(buildTree(["x/y"], { rootPrefix: "x/" })).toEqual([
      { name: "y", path: "y", kind: "file" },
    ]);
  });
});

describe("class names", () => {
  it("merges conflicting Tailwind classes", () => {
    expect(cn("px-2 text-sm", false, "px-4")).toBe("text-sm px-4");
  });
});

describe("applyTheme", () => {
  const classList = { toggle: vi.fn() };
  const style = { setProperty: vi.fn(), removeProperty: vi.fn() };
  const animate = vi.fn();
  const appended: { textContent: string; remove: () => void }[] = [];

  function stubDocument(startViewTransition: ((update: () => void) => object) | null) {
    vi.stubGlobal("window", { innerWidth: 1000, innerHeight: 800 });
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => callback());
    vi.stubGlobal("document", {
      documentElement: { classList, style, animate, offsetWidth: 1 },
      head: {
        appendChild: (node: { textContent: string; remove: () => void }) => appended.push(node),
      },
      createElement: () => ({ textContent: "", remove: vi.fn() }),
      startViewTransition,
    });
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    appended.length = 0;
  });

  it("switches instantly without a button or view transitions", () => {
    stubDocument(null);
    applyTheme(true);
    expect(classList.toggle).toHaveBeenCalledWith("dark", true);
    expect(appended[0].textContent).toContain("transition: none");
    expect(appended[0].remove).toHaveBeenCalled();
  });

  it("reveals the new theme from the button", async () => {
    const finished = Promise.resolve();
    stubDocument((update) => {
      update();
      return { ready: Promise.resolve(), finished };
    });
    applyTheme(
      false,
      {
        getBoundingClientRect: () => ({
          x: 90,
          y: 40,
          top: 40,
          left: 90,
          width: 20,
          height: 20,
          right: 110,
          bottom: 60,
          toJSON: () => ({}),
        }),
      },
      300,
    );
    await finished;
    await Promise.resolve();
    expect(classList.toggle).toHaveBeenCalledWith("dark", false);
    expect(style.setProperty).toHaveBeenCalledWith("--vt-duration", "300ms");
    expect(animate).toHaveBeenCalledWith(
      {
        clipPath: ["circle(0px at 100px 50px)", `circle(${Math.hypot(900, 750)}px at 100px 50px)`],
      },
      expect.objectContaining({ duration: 300, pseudoElement: "::view-transition-new(root)" }),
    );
    expect(style.removeProperty).toHaveBeenCalledWith("--vt-duration");
  });
});
