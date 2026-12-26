import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import type { Owner } from "#lib/server/account.ts";
import {
  accessToken,
  cache,
  entry,
  fakeFetch,
  loadEvent,
  memoryCaches,
  OWNER,
  OWNER_ID,
  request,
  requestEvent,
  resetCloudflare,
  vesper,
} from "./fixtures/cloudflare";
import { GET as listRoute, POST as createRoute } from "../routes/api/memos/+server";
import {
  DELETE as deleteRoute,
  GET as readRoute,
  PATCH as patchRoute,
} from "../routes/api/memos/[id]/+server";
import { GET as tagsRoute } from "../routes/api/tags/+server";
import { load as homeLoad } from "../routes/+page.server";
import { load as archiveLoad } from "../routes/archive/+page.server";
import { load as favoritesLoad } from "../routes/favorites/+page.server";
import { load as chatLoad } from "../routes/chat/+page.server";
import { load as layoutLoad } from "../routes/+layout.server";
import { load as memoLoad } from "../routes/memo/[id]/+page.server";

const pageSchema = z.object({
  memos: z.array(z.object({ id: z.string(), content: z.string(), tags: z.array(z.string()) })),
  nextCursor: z.string().nullable(),
});
const memoSchema = z.object({
  memo: z.object({ id: z.string(), content: z.string(), tags: z.array(z.string()) }),
});

const ID = (n: number) => entry(n).id;
const json = (method: string, body: object) => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

const list = async (path: string, user: Owner | null = null, init: RequestInit = {}) =>
  listRoute(requestEvent("/api/memos", {}, request(path, init), user));
const page = async (path: string, user: Owner | null = null) =>
  pageSchema.parse(await (await list(path, user)).json());
const ids = (memos: { id: string }[]) => memos.map((memo) => memo.id.slice(-1));
const memoEvent = (id: string, init: RequestInit = {}, user: Owner | null = OWNER) =>
  requestEvent("/api/memos/[id]", { id }, request(`/api/memos/${id}`, init), user);

beforeEach(() => {
  resetCloudflare();
  vi.stubGlobal("fetch", fakeFetch);
  vi.stubGlobal("caches", memoryCaches());
  vesper.entries = [
    entry(1, { tags: ["life"], body: "Memo 1" }),
    entry(2, { pinned: "2026-02-02T00:00:00.000Z" }),
    entry(3, { visibility: "private", tags: ["life", "code"], body: "Bridge" }),
    entry(4, { archived: "2026-04-02T00:00:00.000Z", favorite: "2026-04-02T00:00:00.000Z" }),
    entry(5, { photos: ["photo.jpg"] }),
    entry(6, { favorite: "2026-06-02T00:00:00.000Z" }),
  ];
});

describe("memo list API", () => {
  it("shows anonymous visitors only public memos and the owner everything", async () => {
    expect(ids((await page("/api/memos")).memos)).toEqual(["2", "6", "1"]);
    expect(ids((await page("/api/memos", OWNER)).memos)).toEqual(["2", "6", "3", "1"]);
    expect(ids((await page("/api/memos?archivedOnly=true", OWNER)).memos)).toEqual(["4"]);
    expect(ids((await page("/api/memos?favoritesOnly=true", OWNER)).memos)).toEqual(["6"]);
    expect(ids((await page("/api/memos?publicOnly=true&tags=life", OWNER)).memos)).toEqual(["1"]);
    expect(ids((await page("/api/memos?search=bridge&sortByUpdated=true", OWNER)).memos)).toEqual([
      "3",
    ]);
    expect((await page("/api/memos", OWNER)).memos[2].content).toBe("Bridge\n\n#life #code");
  });

  it("lets other sites read it without a login", async () => {
    const response = await list("/api/memos");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.has("access-control-allow-credentials")).toBe(false);
  });

  it("pages with an opaque cursor", async () => {
    const first = await page("/api/memos?limit=2", OWNER);
    if (!first.nextCursor) throw new Error("Expected a second page.");
    const second = await page(`/api/memos?limit=2&cursor=${first.nextCursor}`, OWNER);
    expect([...ids(first.memos), ...ids(second.memos)]).toEqual(["2", "6", "3", "1"]);
    expect(second.nextCursor).toBeNull();
  });

  it("rejects private shelves, foreign tokens and malformed queries", async () => {
    expect((await list("/api/memos?archivedOnly=true")).status).toBe(401);
    expect((await list("/api/memos", null, bearer("not-a-jwt"))).status).toBe(401);
    expect((await list("/api/memos", null, bearer(await accessToken("stranger")))).status).toBe(
      401,
    );
    expect(
      (await list("/api/memos", null, bearer(await accessToken(OWNER_ID, "https://blog.kawa.ee"))))
        .status,
    ).toBe(401);
    expect((await list("/api/memos", null, bearer(await accessToken(OWNER_ID)))).status).toBe(200);
    expect((await list("/api/memos?cursor=nope")).status).toBe(400);
    expect((await list("/api/memos?limit=0")).status).toBe(400);
    expect((await list("/api/memos?date=2026-02-30")).status).toBe(400);
  });
});

describe("memo list cache", () => {
  const expire = () => {
    const stored = cache.values.get("vesper:memos");
    if (!stored) throw new Error("Expected cached memos.");
    stored.metadata = { at: 0 };
  };
  const isolate = async () => {
    vi.resetModules();
    const { loadMemos } = await import("#lib/server/memos/repository.ts");
    const { settle } = await import("./fixtures/cloudflare");
    return { read: async () => ids(await loadMemos(env)), settle };
  };

  it("stale list refreshed in the background", async () => {
    const { read, settle } = await isolate();
    await read();
    vesper.entries.push(entry(7));
    await expect(read()).resolves.not.toContain("7");
    expire();
    await expect(read()).resolves.not.toContain("7");
    await settle();
    await expect(read()).resolves.toContain("7");
  });

  it("one refresh for a burst across isolates", async () => {
    const isolates = [await isolate(), await isolate(), await isolate()];
    await isolates[0].read();
    const load = vesper.requests.length;
    expire();
    vesper.requests = [];
    for (const { read } of isolates) await Promise.all([read(), read()]);
    for (const { settle } of isolates) await settle();
    expect(vesper.requests).toHaveLength(load);
  });

  it("previous list kept when Vesper refuses a refresh", async () => {
    const { read, settle } = await isolate();
    const before = await read();
    expire();
    vesper.tokens.clear();
    await read();
    await expect(settle()).rejects.toThrow("401");
    await expect(read()).resolves.toEqual(before);
  });
});

describe("memo writes", () => {
  it("creates memos with hashtags as tags", async () => {
    const create = (body: object, user: Owner | null = OWNER) =>
      createRoute(requestEvent("/api/memos", {}, request("/api/memos", json("POST", body)), user));
    expect((await create({ content: "x" }, null)).status).toBe(401);
    await expect((await create({ content: " " })).json()).resolves.toEqual({
      error: "Memo content is required.",
    });
    await expect((await create({ content: "x", visibility: "team" })).json()).resolves.toEqual({
      error: "Memo visibility is invalid.",
    });
    await expect((await create({ content: "x", tags: "a" })).json()).resolves.toEqual({
      error: "Memo tags are invalid.",
    });

    const created = await create({ content: "Walk in the park\n#life #outside" });
    expect(created.status).toBe(201);
    const { memo } = memoSchema.parse(await created.json());
    expect(memo.tags).toEqual(["life", "outside"]);
    expect(vesper.entries.at(-1)).toMatchObject({ body: "Walk in the park", favorite: null });
    const tagged = await create({ content: "Plain", tags: ["kept"], favorite: true });
    expect(memoSchema.parse(await tagged.json()).memo.tags).toEqual(["kept"]);
  });

  it("reads, patches and deletes one memo", async () => {
    expect((await readRoute(memoEvent(ID(3), {}, null))).status).toBe(401);
    await expect((await readRoute(memoEvent(ID(3)))).json()).resolves.toMatchObject({
      memo: { content: "Bridge\n\n#life #code" },
    });
    expect((await readRoute(memoEvent(ID(9)))).status).toBe(404);

    for (const key of ["a:png", "b:png", "c:png"]) {
      await cache.put(`memo-og:${ID(1)}:${key}`, "image");
    }
    const patch = (id: string, body: object, user: Owner | null = OWNER) =>
      patchRoute(memoEvent(id, json("PATCH", body), user));
    expect((await patch(ID(1), {}, null)).status).toBe(401);
    const rejection = async (body: object) => (await patch(ID(1), body)).json();
    await expect(rejection({ content: "" })).resolves.toEqual({
      error: "Memo content cannot be empty.",
    });
    await expect(rejection({ visibility: "team" })).resolves.toEqual({
      error: "Memo visibility is invalid.",
    });
    await expect(rejection({ tags: [1] })).resolves.toEqual({ error: "Memo tags are invalid." });
    await expect(rejection({ pinned: "yes" })).resolves.toEqual({
      error: "Memo update payload is invalid.",
    });
    const updated = memoSchema.parse(await (await patch(ID(1), { content: "New #fresh" })).json());
    expect(updated.memo.tags).toEqual(["fresh"]);
    expect([...cache.values.keys()].some((key) => key.startsWith("memo-og:"))).toBe(false);
    const pinned = await patch(ID(1), { pinned: true, tags: ["a"], visibility: "private" });
    expect(memoSchema.parse(await pinned.json()).memo.tags).toEqual(["a"]);
    expect((await patch(ID(9), { pinned: true })).status).toBe(404);

    expect((await deleteRoute(memoEvent(ID(1), { method: "DELETE" }, null))).status).toBe(401);
    expect((await deleteRoute(memoEvent(ID(1), { method: "DELETE" }))).status).toBe(204);
    expect((await deleteRoute(memoEvent(ID(1), { method: "DELETE" }))).status).toBe(404);
  });

  it("one entry read back after a write", async () => {
    await page("/api/memos");
    vesper.requests = [];
    await patchRoute(memoEvent(ID(1), json("PATCH", { archived: true })));
    await deleteRoute(memoEvent(ID(2), { method: "DELETE" }));
    expect(vesper.requests).toEqual([
      `PATCH /api/entries/${ID(1)}`,
      `GET /api/entries/${ID(1)}`,
      `DELETE /api/entries/${ID(2)}`,
    ]);
    expect(ids((await page("/api/memos", OWNER)).memos)).toEqual(["6", "3"]);
    expect(ids((await page("/api/memos?archivedOnly=true", OWNER)).memos)).toEqual(["4", "1"]);
  });

  it("surfaces unexpected Vesper failures", async () => {
    vesper.tokens.delete("test-token");
    await expect(patchRoute(memoEvent(ID(1), json("PATCH", { pinned: true })))).rejects.toThrow(
      "401",
    );
    await expect(deleteRoute(memoEvent(ID(1), { method: "DELETE" }))).rejects.toThrow("401");
  });

  it("lists tag counts for the owner", async () => {
    const tags = (user: Owner | null) =>
      tagsRoute(requestEvent("/api/tags", {}, request("/api/tags"), user));
    expect((await tags(null)).status).toBe(401);
    await expect((await tags(OWNER)).json()).resolves.toEqual({
      tags: [
        { name: "life", count: 2 },
        { name: "code", count: 1 },
      ],
    });
  });
});

describe("pages", () => {
  it("renders the timeline with stats, tags and activity", async () => {
    await expect(homeLoad(loadEvent("/", {}, request("/")))).resolves.toMatchObject({
      memos: [{ id: ID(2) }, { id: ID(6) }, { id: ID(1) }],
      memoStats: { total: 3, today: 0 },
      tags: [{ name: "life", count: 1 }],
    });
    await expect(
      homeLoad(loadEvent("/", {}, request("/?view=public&sort=updated&tags=Life"), OWNER)),
    ).resolves.toMatchObject({ memos: [{ id: ID(1) }], filters: { tags: ["life"] } });
    await expect(
      homeLoad(loadEvent("/", {}, request(`/?search=${"x".repeat(49)}`))),
    ).rejects.toMatchObject({ status: 400 });
    await expect(homeLoad(loadEvent("/", {}, request("/?date=2026-13-01")))).rejects.toMatchObject({
      status: 400,
    });
  });

  it("keeps the archive, favorites and chat for the owner", async () => {
    const archive = (path: string, user: Owner | null = OWNER) =>
      archiveLoad(loadEvent("/archive", {}, request(path), user));
    const favorites = (path: string, user: Owner | null = OWNER) =>
      favoritesLoad(loadEvent("/favorites", {}, request(path), user));
    const tooLong = `?search=${"x".repeat(49)}`;
    for (const shelf of [archive, favorites]) {
      await expect(shelf("/", null)).rejects.toMatchObject({ status: 302, location: "/" });
      await expect(shelf(`/${tooLong}`)).rejects.toMatchObject({ status: 400 });
      await expect(shelf("/?date=nope")).rejects.toMatchObject({ status: 400 });
    }
    await expect(
      archiveLoad(loadEvent("/archive", {}, request("/archive"), OWNER)),
    ).resolves.toMatchObject({ memos: [{ id: ID(4) }] });
    await expect(
      favoritesLoad(loadEvent("/favorites", {}, request("/favorites"), OWNER)),
    ).resolves.toMatchObject({ memos: [{ id: ID(6) }] });

    await expect(chatLoad(loadEvent("/chat", {}, request("/chat")))).rejects.toMatchObject({
      status: 302,
    });
    await expect(chatLoad(loadEvent("/chat", {}, request("/chat"), OWNER))).resolves.toEqual({
      user: OWNER,
    });
    await expect(layoutLoad(loadEvent("/", {}, request("/"), OWNER))).resolves.toEqual({
      user: OWNER,
    });
  });

  it("describes public memos for crawlers and hides private ones", async () => {
    const memo = (id: string, user: Owner | null = null) =>
      memoLoad(loadEvent("/memo/[id]", { id }, request(`/memo/${id}`), user));
    await expect(memo(ID(9))).rejects.toMatchObject({ status: 404 });
    await expect(memo(ID(3))).rejects.toMatchObject({ status: 404 });
    await expect(memo(ID(3), OWNER)).resolves.toMatchObject({
      meta: { robots: "noindex, nofollow" },
    });
    await expect(memo(ID(1))).resolves.toMatchObject({
      meta: {
        title: "Memo 1",
        canonical: `https://memos.example.com/memo/${ID(1)}`,
        ogImage: expect.stringContaining(`/api/memos/${ID(1)}/og?v=`),
        jsonLd: { "@type": "SocialMediaPosting", keywords: ["life"] },
      },
    });
  });
});
