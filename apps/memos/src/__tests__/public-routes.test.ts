import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import type { Owner } from "#lib/server/account.ts";
import {
  cache,
  respond,
  entry,
  fakeFetch,
  OWNER,
  request,
  resetCloudflare,
  vesper,
  visit,
  web,
} from "./fixtures/cloudflare";

vi.mock("@resvg/resvg-wasm/index_bg.wasm", () => ({ default: "wasm" }));
vi.mock("@resvg/resvg-wasm", () => ({
  initWasm: async () => {},
  Resvg: class {
    render() {
      return { asPng: () => new Uint8Array([137, 80, 78, 71]), free: () => {} };
    }
    free() {}
  },
}));

import openapi from "../../public/api/openapi.json";
import { GET as memosRoute } from "../../routes/api/memos/index";
import { GET as ogRoute } from "../../routes/api/memos/[id]/og";
import { POST as importRoute } from "../../routes/api/memos/import/x";
import { GET as llmsRoute } from "../../routes/llms.txt";
import { GET as rssRoute } from "../../routes/rss.xml";
import { GET as sitemapRoute } from "../../routes/sitemap.xml";
import { GET as markdownRoute } from "../../routes/memo/[id].md";
import csrf from "../../middleware/01.csrf";
import markdown from "../../middleware/02.markdown";
import { GET as robotsRoute } from "../../routes/robots.txt";
import { GET as catalogRoute } from "../../routes/.well-known/api-catalog";
import { GET as aiCatalogRoute } from "../../routes/.well-known/ai-catalog.json";
import { GET as serverCardRoute } from "../../routes/api/mcp/server-card";
import { GET as resourceRoute } from "../../routes/.well-known/oauth-protected-resource";

const ID = (n: number) => entry(n).id;
const FONT_CSS = "https://fonts.googleapis.com/css2";

beforeEach(() => {
  resetCloudflare();
  vi.stubGlobal("fetch", fakeFetch);
  vesper.entries = [
    entry(1, { tags: ["life"], body: "**Hello** & <world> 🌿" }),
    entry(2, { visibility: "private" }),
  ];
  web.set(FONT_CSS, (incoming) =>
    new URL(incoming.url).searchParams.get("family") === "Noto Emoji"
      ? new Response("/* no font */")
      : new Response("@font-face { src: url(https://fonts.gstatic.com/font.ttf) }"),
  );
  web.set("https://fonts.gstatic.com/font.ttf", () => new Response(new Uint8Array([1, 2, 3])));
});

describe("Open Graph images", () => {
  const og = (id: string, query = "") =>
    respond(ogRoute, "/api/memos/[id]/og", request(`/api/memos/${id}/og${query}`));

  it("renders public memos and hides private ones", async () => {
    expect((await og(ID(2))).status).toBe(404);
    const svg = await og(ID(1), "?format=svg");
    expect(svg.headers.get("content-type")).toBe("image/svg+xml");
    await expect(svg.text()).resolves.toContain("Hello &amp; world 🌿");
  });

  it("renders a PNG once and serves it from KV afterwards", async () => {
    const first = await og(ID(1));
    expect(first.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
    const fonts = [...cache.values.keys()].filter((key) => key.startsWith("og-font:"));
    expect(fonts).toHaveLength(2);

    web.clear();
    const second = await og(ID(1));
    expect(second.headers.get("cache-control")).toBe("public, max-age=86400, s-maxage=86400");
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });
});

describe("X import", () => {
  const post = (body: object, user: Owner | null = OWNER) =>
    respond(
      importRoute,
      "/api/memos/import/x",
      request("/api/memos/import/x", { method: "POST", body: JSON.stringify(body) }),
      user,
    );
  const tweet = {
    text: "Sunset",
    url: "https://x.com/someone/status/12345",
    author: { name: "Someone", screen_name: "someone" },
    media: {
      photos: [{ type: "photo", url: "https://pbs.twimg.com/a.jpg", altText: "A [red]\nsky" }],
    },
  };

  it("imports a post with its photos as a favorite memo", async () => {
    web.set("https://api.fxtwitter.com/status/12345", () => Response.json({ tweet }));
    const response = await post({
      url: "https://x.com/someone/status/12345",
      visibility: "public",
    });
    expect(response.status).toBe(201);
    expect(vesper.entries.at(-1)).toMatchObject({
      favorite: "2026-12-01T00:00:00.000Z",
      body: expect.stringContaining("![A \\[red\\] sky](<https://pbs.twimg.com/a.jpg>)"),
    });

    web.set("https://api.fxtwitter.com/status/12345", () =>
      Response.json({ tweet: { ...tweet, media: {} } }),
    );
    const plain = await post({
      url: "https://twitter.com/someone/status/12345",
      visibility: "private",
    });
    expect(plain.status).toBe(201);
  });

  it("explains every rejected import", async () => {
    expect((await post({}, null)).status).toBe(401);
    await expect((await post({ url: "" })).json()).resolves.toEqual({
      error: "A valid X post URL is required.",
    });
    await expect(
      (await post({ url: "https://example.com/a", visibility: "public" })).json(),
    ).resolves.toEqual({ error: "Paste a valid X post URL." });
    const missing = await post({ url: "https://x.com/a/status/404404", visibility: "public" });
    expect(missing.status).toBe(404);
    web.set("https://api.fxtwitter.com/status/500500", () => new Response("", { status: 500 }));
    const failing = await post({ url: "https://x.com/a/status/500500", visibility: "public" });
    expect(failing.status).toBe(502);
    web.set("https://api.fxtwitter.com/status/12345", () => Response.json({ tweet: {} }));
    await expect(
      (await post({ url: "https://x.com/a/status/12345", visibility: "public" })).json(),
    ).resolves.toEqual({ error: "X returned an unsupported post response." });
  });
});

describe("discovery documents", () => {
  it("lists only public memos for feeds and crawlers", async () => {
    const llms = await (await respond(llmsRoute, "/llms.txt", request("/llms.txt"))).text();
    expect(llms).toContain(`(https://memos.example.com/memo/${ID(1)})`);
    expect(llms).not.toContain(ID(2));
    const rss = await (await respond(rssRoute, "/rss.xml", request("/rss.xml"))).text();
    expect(rss).toContain("<category>life</category>");
    const sitemap = await respond(sitemapRoute, "/sitemap.xml", request("/sitemap.xml"));
    expect(sitemap.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    await expect(sitemap.text()).resolves.not.toContain(ID(2));
    const robots = await respond(robotsRoute, "/robots.txt", request("/robots.txt"));
    await expect(robots.text()).resolves.toContain(
      "Sitemap: https://memos.example.com/sitemap.xml",
    );
  });

  it("memo Markdown sources", async () => {
    const source = (n: number) => respond(markdownRoute, "/memo/[id]", request(`/memo/${ID(n)}`));
    const memo = await source(1);
    expect(memo.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    await expect(memo.text()).resolves.toContain("**Hello** & <world> 🌿");
    expect((await source(2)).status).toBe(404);
  });

  it("page Markdown negotiation", async () => {
    const negotiate = (path: string, accept = "text/markdown") =>
      visit(markdown, request(path, { headers: { accept } }));
    const home = await negotiate("/");
    expect(home.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(home.headers.get("vary")).toBe("Accept");
    await expect(home.text()).resolves.toContain("# My Memos");
    const html = await negotiate("/", "text/html");
    expect(html.headers.get("vary")).toBe("Accept");
    await expect(html.json()).resolves.toMatchObject({ page: "/" });
    await expect((await negotiate("/?tags=life")).json()).resolves.toMatchObject({ page: "/" });
    await expect((await negotiate(`/memo/${ID(1)}`)).text()).resolves.toContain(
      "**Hello** & <world> 🌿",
    );
    expect((await negotiate(`/memo/${ID(2)}`)).status).toBe(404);
  });

  it("forms from other sites refused, API clients accepted", async () => {
    const send = async (headers: Record<string, string>) =>
      (await visit(csrf, request("/api/memos", { method: "POST", headers }))).status;
    const form = { "content-type": "application/x-www-form-urlencoded" };
    await expect(send({ ...form, origin: "https://evil.example" })).resolves.toBe(403);
    await expect(send({ ...form, origin: "https://memos.example.com" })).resolves.toBe(200);
    await expect(send({ authorization: "Bearer token" })).resolves.toBe(200);
  });

  it("OpenAPI routes", () => {
    const internal = ["/chat", "/mcp", "/mcp/server-card", "/memos/import/x"];
    const routes = Object.keys(import.meta.glob("../../routes/api/**/*.ts"))
      .map((file) =>
        file
          .replace("../../routes/api", "")
          .replace(/(\/index)?\.ts$/, "")
          .replace(/\[(\w+)\]/g, "{$1}"),
      )
      .filter((path) => !internal.includes(path));
    expect(Object.keys(openapi.paths).toSorted()).toEqual([...routes, "/memo/{id}.md"].toSorted());
  });

  it("OpenAPI memo fields", async () => {
    const response = await respond(memosRoute, "/api/memos", request("/api/memos"));
    const { memos } = z
      .object({ memos: z.array(z.record(z.string(), z.json())) })
      .parse(await response.json());
    expect(Object.keys(memos[0]).toSorted()).toEqual(
      openapi.components.schemas.Memo.required.toSorted(),
    );
  });

  it("MCP server card", async () => {
    const path = "/.well-known/ai-catalog.json";
    const catalog = await respond(aiCatalogRoute, path, request(path));
    expect(catalog.headers.get("content-type")).toBe("application/ai-catalog+json");
    await expect(catalog.json()).resolves.toMatchObject({
      entries: [{ url: "https://memos.example.com/api/mcp/server-card" }],
    });
    const card = await respond(
      serverCardRoute,
      "/api/mcp/server-card",
      request("/api/mcp/server-card"),
    );
    expect(card.headers.get("content-type")).toBe("application/mcp-server-card+json");
    await expect(card.json()).resolves.toMatchObject({
      remotes: [{ type: "streamable-http", url: "https://memos.example.com/api/mcp" }],
    });
  });

  it("publishes the API catalog and protected resource metadata", async () => {
    const catalog = await respond(
      catalogRoute,
      "/.well-known/api-catalog",
      request("/.well-known/api-catalog"),
    );
    await expect(catalog.json()).resolves.toMatchObject({
      linkset: [{ anchor: "https://memos.example.com/api" }],
    });
    const resource = await respond(
      resourceRoute,
      "/.well-known/oauth-protected-resource",
      request("/.well-known/oauth-protected-resource"),
    );
    await expect(resource.json()).resolves.toMatchObject({
      authorization_servers: ["https://auth.yiming1234.cn/api/auth"],
    });
  });
});
