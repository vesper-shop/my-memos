import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Owner } from "#lib/server/account.ts";
import {
  cache,
  entry,
  fakeFetch,
  OWNER,
  request,
  requestEvent,
  resetCloudflare,
  vesper,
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

import { GET as ogRoute } from "../routes/api/memos/[id]/og/+server";
import { POST as importRoute } from "../routes/api/memos/import/x/+server";
import { GET as llmsRoute } from "../routes/llms.txt/+server";
import { GET as rssRoute } from "../routes/rss.xml/+server";
import { GET as sitemapRoute } from "../routes/sitemap.xml/+server";
import { GET as robotsRoute } from "../routes/robots.txt/+server";
import { GET as catalogRoute } from "../routes/.well-known/api-catalog/+server";
import { GET as resourceRoute } from "../routes/.well-known/oauth-protected-resource/+server";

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
    ogRoute(requestEvent("/api/memos/[id]/og", { id }, request(`/api/memos/${id}/og${query}`)));

  it("renders public memos and hides private ones", async () => {
    await expect(og(ID(2))).rejects.toMatchObject({ status: 404 });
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
    importRoute(
      requestEvent(
        "/api/memos/import/x",
        {},
        request("/api/memos/import/x", { method: "POST", body: JSON.stringify(body) }),
        user,
      ),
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
    const llms = await (
      await llmsRoute(requestEvent("/llms.txt", {}, request("/llms.txt")))
    ).text();
    expect(llms).toContain(`(https://memos.example.com/memo/${ID(1)})`);
    expect(llms).not.toContain(ID(2));
    const rss = await (await rssRoute(requestEvent("/rss.xml", {}, request("/rss.xml")))).text();
    expect(rss).toContain("<category>life</category>");
    const sitemap = await sitemapRoute(requestEvent("/sitemap.xml", {}, request("/sitemap.xml")));
    expect(sitemap.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    await expect(sitemap.text()).resolves.not.toContain(ID(2));
    const robots = await robotsRoute(requestEvent("/robots.txt", {}, request("/robots.txt")));
    await expect(robots.text()).resolves.toContain(
      "Sitemap: https://memos.example.com/sitemap.xml",
    );
  });

  it("publishes the API catalog and protected resource metadata", async () => {
    const catalog = await catalogRoute(
      requestEvent("/.well-known/api-catalog", {}, request("/.well-known/api-catalog")),
    );
    await expect(catalog.json()).resolves.toMatchObject({
      linkset: [{ anchor: "https://memos.example.com/api" }],
    });
    const resource = await resourceRoute(
      requestEvent(
        "/.well-known/oauth-protected-resource",
        {},
        request("/.well-known/oauth-protected-resource"),
      ),
    );
    await expect(resource.json()).resolves.toMatchObject({
      authorization_servers: ["https://auth.yiming1234.cn/api/auth"],
    });
  });
});
