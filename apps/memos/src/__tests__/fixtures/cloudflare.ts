import { INVALID_SPAN_CONTEXT, trace } from "@opentelemetry/api";
import type { Cookies, RequestEvent, ServerLoadEvent } from "@sveltejs/kit";
import type { RouteId, RouteParams } from "$app/types";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { z } from "zod";
import { ISSUER, RESOURCE, type Owner } from "#lib/server/account.ts";

const VESPER = "https://noted-this.date";
const PAGE_SIZE = 2;

type KvValue = string | ArrayBuffer;
type KvType = "text" | "json" | "arrayBuffer";
type Stored = { value: KvValue; metadata: { at: number } | null };

export function memoryKv() {
  const values = new Map<string, Stored>();
  const read = (key: string, type: KvType): KvValue | object | null => {
    const stored = values.get(key);
    if (!stored) return null;
    if (type === "json" && !(stored.value instanceof ArrayBuffer)) return JSON.parse(stored.value);
    return stored.value;
  };
  return {
    values,
    async get(key: string, type: KvType = "text") {
      return read(key, type);
    },
    async getWithMetadata(key: string, type: KvType = "text") {
      const stored = values.get(key);
      return { value: read(key, type), metadata: stored ? stored.metadata : null };
    },
    async put(key: string, value: KvValue, options: KVNamespacePutOptions = {}) {
      values.set(key, { value, metadata: "metadata" in options ? options.metadata : null });
    },
    async delete(key: string) {
      values.delete(key);
    },
    async list(options: KVNamespaceListOptions) {
      const { prefix, cursor } = options;
      if (!prefix) throw new Error("Expected a KV prefix.");
      const names = [...values.keys()]
        .filter((name) => name.startsWith(prefix) && (!cursor || name > cursor))
        .sort();
      const keys = names.slice(0, PAGE_SIZE).map((name) => ({ name }));
      const complete = names.length <= PAGE_SIZE;
      return { keys, list_complete: complete, cursor: complete ? "" : keys[keys.length - 1].name };
    },
  };
}

export function memoryCaches() {
  const stored = new Set<string>();
  return {
    async open() {
      return {
        match: async (url: string) => (stored.has(url) ? new Response("stored") : null),
        put: async (url: string) => {
          stored.add(url);
        },
      };
    },
  };
}

export function memoryBucket() {
  const objects = new Map<string, { text: string; etag: string }>();
  let version = 0;
  const view = (stored: { text: string; etag: string }) => ({
    etag: stored.etag,
    text: async () => stored.text,
  });
  const seed = (key: string, text: string) => {
    version += 1;
    const stored = { text, etag: `etag-${version}` };
    objects.set(key, stored);
    return view(stored);
  };
  return {
    objects,
    seed,
    async head(key: string) {
      const stored = objects.get(key);
      return stored ? { etag: stored.etag } : null;
    },
    async get(key: string) {
      const stored = objects.get(key);
      return stored ? view(stored) : null;
    },
    async put(key: string, text: string, options: { onlyIf: { etagMatches: string } }) {
      const current = objects.get(key);
      if (!current || current.etag !== options.onlyIf.etagMatches) return null;
      return seed(key, text);
    },
  };
}

export interface Entry {
  id: string;
  body: string;
  tags: string[];
  visibility: "public" | "private";
  pinned: string | null;
  favorite: string | null;
  archived: string | null;
  occurred: string;
  photos: string[];
}

const kv = memoryKv();
const bucket = memoryBucket();
const pending: Promise<void>[] = [];

export const OWNER_ID = "owner-id";
export const env = { MEMOS_CACHE: kv, MEMOS_BUCKET: bucket, VESPER_TOKEN: "test-token", OWNER_ID };

const signing = await generateKeyPair("ES256");
const jwks = { keys: [{ ...(await exportJWK(signing.publicKey)), kid: "test", alg: "ES256" }] };

export const accessToken = (sub: string, audience: string = RESOURCE) =>
  new SignJWT({ scope: "openid profile" })
    .setProtectedHeader({ alg: "ES256", kid: "test" })
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(signing.privateKey);

export function waitUntil(promise: Promise<void>) {
  pending.push(promise);
}

export const vesper = {
  entries: new Array<Entry>(),
  tokens: new Map<string, string>(),
  requests: new Array<string>(),
  registrations: 0,
};

export const web = new Map<string, (request: Request) => Response | Promise<Response>>();
export const cache = kv;
export const files = bucket;

export async function settle() {
  await Promise.all(pending.splice(0));
}

export function resetCloudflare() {
  kv.values.clear();
  bucket.objects.clear();
  pending.length = 0;
  vesper.entries = [];
  vesper.requests = [];
  vesper.registrations = 0;
  vesper.tokens = new Map([["test-token", "owner"]]);
  web.clear();
  env.VESPER_TOKEN = "test-token";
}

export function entry(id: number, fields: Partial<Entry> = {}): Entry {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    body: `Memo ${id}`,
    tags: [],
    visibility: "public",
    pinned: null,
    favorite: null,
    archived: null,
    occurred: `2026-0${id}-01T12:00:00.000Z`,
    photos: [],
    ...fields,
  };
}

const visibility = z.enum(["public", "private"]);
const createSchema = z.object({
  body: z.string(),
  tags: z.array(z.string()),
  visibility,
  favorite: z.boolean(),
});
const patchSchema = z.object({
  body: z.string().nullable(),
  tags: z.array(z.string()).nullable(),
  visibility: visibility.nullable(),
  pinned: z.boolean().nullable(),
  favorite: z.boolean().nullable(),
  archived: z.boolean().nullable(),
});

const flag = (value: boolean | null, current: string | null) =>
  value === null ? current : value ? "2026-12-01T00:00:00.000Z" : null;

async function vesperRoute(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  vesper.requests.push(`${request.method} ${path}`);
  if (path === "/.well-known/oauth-authorization-server/api/auth") {
    return Response.json({
      authorization_endpoint: `${VESPER}/api/auth/authorize`,
      token_endpoint: `${VESPER}/api/auth/token`,
      registration_endpoint: `${VESPER}/api/auth/register`,
    });
  }
  if (path === "/api/auth/register") {
    vesper.registrations += 1;
    return Response.json({ client_id: `client-${vesper.registrations}` });
  }
  if (path === "/api/auth/token") {
    const code = new URLSearchParams(await request.text()).get("code");
    if (code === "bad") return new Response("invalid_grant", { status: 400 });
    return Response.json({ access_token: `${code}-token` });
  }
  const who = vesper.tokens.get(
    String(request.headers.get("authorization")).replace("Bearer ", ""),
  );
  if (!who) return new Response("unauthorized", { status: 401 });
  if (path === "/api/workspace") {
    return Response.json({
      workspace: { id: `workspace-${who}`, handle: who },
      profile: { name: who, image: null },
    });
  }
  if (path === "/api/entries/documents") {
    const shelf = vesper.entries
      .filter((item) => (url.searchParams.get("in") === "archive") === (item.archived !== null))
      .sort((a, b) => b.occurred.localeCompare(a.occurred));
    const before = url.searchParams.get("before");
    const start = before ? shelf.findIndex((item) => item.id === before) + 1 : 0;
    const page = shelf.slice(start, start + PAGE_SIZE);
    return Response.json({
      documents: page.map(({ body, ...meta }) => ({ meta, body })),
      next: start + PAGE_SIZE < shelf.length ? page[page.length - 1].id : null,
    });
  }
  if (path === "/api/entries" && request.method === "POST") {
    const input = createSchema.parse(await request.json());
    const created = entry(vesper.entries.length + 1, {
      id: crypto.randomUUID(),
      body: input.body,
      tags: input.tags,
      visibility: input.visibility,
      favorite: flag(input.favorite, null),
      occurred: new Date().toISOString(),
    });
    vesper.entries.push(created);
    return Response.json({ id: created.id }, { status: 201 });
  }
  const target = vesper.entries.find((item) => path === `/api/entries/${item.id}`);
  if (target && request.method === "GET") {
    const { body, ...meta } = target;
    return Response.json({ meta, body, photos: [] });
  }
  if (target && request.method === "PATCH") {
    const input = patchSchema.parse(await request.json());
    if (input.body !== null) target.body = input.body;
    if (input.tags !== null) target.tags = input.tags;
    if (input.visibility !== null) target.visibility = input.visibility;
    target.pinned = flag(input.pinned, target.pinned);
    target.favorite = flag(input.favorite, target.favorite);
    target.archived = flag(input.archived, target.archived);
    return Response.json({ id: target.id });
  }
  if (target && request.method === "DELETE") {
    vesper.entries = vesper.entries.filter((item) => item !== target);
    return new Response(null, { status: 204 });
  }
  return new Response("missing", { status: 404 });
}

export async function fakeFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin === VESPER) return vesperRoute(request);
  if (url.href === `${ISSUER}/jwks`) return Response.json(jwks);
  const handler = web.get(`${url.origin}${url.pathname}`);
  return handler ? handler(request) : new Response("not found", { status: 404 });
}

export function cookieJar(initial: Record<string, string> = {}): Cookies {
  const values = new Map(Object.entries(initial));
  return {
    get: (name) => values.get(name),
    getAll: () => [...values].map(([name, value]) => ({ name, value })),
    set: (name, value) => {
      values.set(name, value);
    },
    delete: (name) => {
      values.delete(name);
    },
    serialize: (name, value) => `${name}=${value}`,
    parse: (header) => {
      const [name, value] = header.split(";")[0].split("=");
      return { name, value };
    },
  };
}

export const OWNER: Owner = {
  name: "owner",
  image: null,
};

const span = trace.wrapSpanContext(INVALID_SPAN_CONTEXT);

export function request(path: string, init: RequestInit = {}) {
  return new Request(new URL(path, "https://memos.example.com"), init);
}

export function requestEvent<Route extends RouteId>(
  route: Route,
  params: RouteParams<Route>,
  incoming: Request,
  user: Owner | null = null,
  cookies: Cookies = cookieJar(),
): RequestEvent<RouteParams<Route>, Route> {
  return {
    cookies,
    fetch,
    getClientAddress: () => "127.0.0.1",
    locals: { user },
    params,
    platform: {},
    request: incoming,
    route: { id: route },
    setHeaders: () => {},
    url: new URL(incoming.url),
    isDataRequest: false,
    isSubRequest: false,
    isRemoteRequest: false,
    tracing: { enabled: false, root: span, current: span },
  };
}

export function loadEvent<Route extends RouteId>(
  route: Route,
  params: RouteParams<Route>,
  incoming: Request,
  user: Owner | null = null,
): ServerLoadEvent<RouteParams<Route>, { user: Owner | null }, Route> {
  return {
    ...requestEvent(route, params, incoming, user),
    parent: async () => ({ user }),
    depends: () => {},
    untrack: (fn) => fn(),
  };
}
