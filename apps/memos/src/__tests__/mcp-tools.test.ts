import { connectMcp, type McpConnection } from "@my-memos/ai-core";
import type { McpHttpHandler } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { DomainError, normalizeDomainError } from "#lib/server/mcp/errors.ts";
import { createMemosMcpHandler } from "#lib/server/mcp/server.ts";
import type { McpPrincipal } from "#lib/server/mcp/types.ts";
import { readLimitedText } from "#lib/server/mcp/utils.ts";
import { GET as mcpStream, POST as mcpRoute } from "../../routes/api/mcp/index";
import {
  accessToken,
  respond,
  entry,
  fakeFetch,
  files,
  OWNER_ID,
  request,
  resetCloudflare,
  vesper,
  web,
} from "./fixtures/cloudflare";

type Args = Record<string, string | number | boolean | string[] | null>;

const handlers: McpHttpHandler[] = [];
const connections: McpConnection[] = [];
const ID = (n: number) => entry(n).id;

async function tools(principal: McpPrincipal = "user") {
  const handler = createMemosMcpHandler(env, principal);
  handlers.push(handler);
  const connection = await connectMcp({
    url: "https://mcp.test/api/mcp",
    fetch: (input, init) => handler.fetch(new Request(input, init)),
  });
  connections.push(connection);
  return (name: string, args: Args = {}) => connection.client.callTool({ name, arguments: args });
}

const failure = (code: string, message: string) => ({
  isError: true,
  structuredContent: { error: { code, message } },
});

beforeEach(() => {
  resetCloudflare();
  vi.stubGlobal("fetch", fakeFetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vesper.entries = [
    entry(1, { tags: ["life"], body: "Tea with friends" }),
    entry(2, { tags: ["code"], body: "Ship the parser" }),
    entry(3, { archived: "2026-03-02T00:00:00.000Z", body: "Old tea" }),
  ];
});

afterEach(async () => {
  await Promise.all(connections.splice(0).map((connection) => connection.close()));
  await Promise.all(handlers.splice(0).map((handler) => handler.close()));
});

describe("memo tools", () => {
  it("reads, searches and lists memos", async () => {
    const call = await tools();
    await expect(call("list_tags")).resolves.toMatchObject({
      structuredContent: {
        tags: [
          { name: "code", count: 1 },
          { name: "life", count: 1 },
        ],
      },
    });
    await expect(
      call("list_memos", { fromDate: "2026-02-01", toDate: "2026-02-01", tags: ["code"] }),
    ).resolves.toMatchObject({ structuredContent: { memos: [{ id: ID(2) }] } });
    await expect(call("search_memos", { query: "tea" })).resolves.toMatchObject({
      structuredContent: { type: "memo-search-results", memos: [{ id: ID(1) }] },
    });
    await expect(call("search_memos", { query: " " })).resolves.toMatchObject({ isError: true });
    await expect(call("get_memo", { id: ID(1) })).resolves.toMatchObject({
      structuredContent: { memo: { content: "Tea with friends\n\n#life" } },
    });
    await expect(call("get_memo", { id: ID(9) })).resolves.toMatchObject(
      failure("not_found", "Memo not found."),
    );
  });

  it("creates, updates and deletes memos", async () => {
    const call = await tools();
    const created = z
      .object({ structuredContent: z.object({ memo: z.object({ id: z.string() }) }) })
      .parse(await call("create_memo", { content: "Draft #idea" }));
    const id = created.structuredContent.memo.id;
    await expect(call("update_memo", { id })).resolves.toMatchObject(
      failure("invalid_input", "No changes specified."),
    );
    await expect(call("update_memo", { id, pinned: true })).resolves.toMatchObject({
      structuredContent: { memo: { pinned: true, tags: ["idea"] } },
    });
    await expect(call("delete_memo", { id })).resolves.toMatchObject({
      structuredContent: { id, deleted: true },
    });
    await expect(call("delete_memo", { id })).resolves.toMatchObject(
      failure("not_found", `Memo not found: ${id}`),
    );
  });

  it("edits the long-term memory file", async () => {
    const call = await tools();
    await expect(
      call("update_memory", { old_text: "", new_text: "- Likes tea" }),
    ).resolves.toMatchObject(failure("internal_failure", "The operation failed."));
    files.seed("agent/MEMORY.md", "# Memory\n");
    await expect(
      call("update_memory", { old_text: "", new_text: "- Likes tea" }),
    ).resolves.toMatchObject({ structuredContent: { updated: true } });
    expect(files.objects.get("agent/MEMORY.md")).toMatchObject({
      text: "# Memory\n\n- Likes tea\n",
    });
  });
});

describe("web tools", () => {
  it("searches the web with Tavily", async () => {
    web.set("https://api.tavily.com/search", async (incoming) => {
      const body = z
        .object({ api_key: z.string(), query: z.string(), max_results: z.number() })
        .parse(await incoming.json());
      return Response.json({ answer: `${body.api_key}:${body.query}:${body.max_results}` });
    });
    const call = await tools();
    await expect(call("web_search", { query: "tea" })).resolves.toMatchObject({
      structuredContent: { answer: "tavily-key:tea:5" },
    });
  });

  it("fetches raw pages as Markdown, JSON or text", async () => {
    web.set(
      "https://example.com/page",
      () =>
        new Response("<html><body><nav>menu</nav><h1>Title</h1><p>Body</p></body></html>", {
          headers: { "content-type": "text/html" },
        }),
    );
    web.set("https://example.com/data", () => Response.json({ ok: true }));
    web.set("https://example.com/text", () => new Response("  line\n\n\n\nnext  "));
    web.set(
      "https://example.com/huge",
      () => new Response("x", { headers: { "content-length": "2000000" } }),
    );
    web.set("https://example.com/broken", () => new Response("", { status: 500 }));
    web.set("https://example.com/slow", () => {
      throw new Error("The operation was aborted.");
    });
    const call = await tools();
    await expect(call("fetch_raw", { url: "https://example.com/page" })).resolves.toMatchObject({
      content: [{ text: "# Title\n\nBody" }],
    });
    await expect(call("fetch_raw", { url: "https://example.com/data" })).resolves.toMatchObject({
      structuredContent: { ok: true },
    });
    await expect(call("fetch_raw", { url: "https://example.com/text" })).resolves.toMatchObject({
      content: [{ text: "line\n\nnext" }],
    });
    await expect(call("fetch_raw", { url: "https://example.com/huge" })).resolves.toMatchObject(
      failure("upstream_failure", "URL response exceeds the 1000000-byte limit."),
    );
    await expect(call("fetch_raw", { url: "https://example.com/broken" })).resolves.toMatchObject(
      failure("upstream_failure", "URL returned 500 ."),
    );
    await expect(call("fetch_raw", { url: "https://example.com/missing" })).resolves.toMatchObject({
      structuredContent: { error: { code: "not_found" } },
    });
    await expect(call("fetch_raw", { url: "https://example.com/slow" })).resolves.toMatchObject(
      failure("timeout", "Operation cancelled or timed out."),
    );
    await expect(call("fetch_raw", { url: "http://10.0.0.1/" })).resolves.toMatchObject({
      isError: true,
    });
  });

  it("extracts readable articles with Defuddle", async () => {
    web.set(
      "https://example.com/article",
      () =>
        new Response(
          "<html><head><title>Notes</title></head><body><article><h1>Notes</h1><p>A long enough paragraph about tea and code.</p></article></body></html>",
        ),
    );
    web.set("https://example.com/empty", () => new Response("<html><body></body></html>"));
    const call = await tools();
    await expect(call("fetch_url", { url: "https://example.com/article" })).resolves.toMatchObject({
      structuredContent: {
        source: "https://example.com/article",
        content: expect.stringContaining("tea and code"),
      },
    });
    await expect(call("fetch_url", { url: "https://example.com/empty" })).resolves.toMatchObject(
      failure("upstream_failure", "No readable page content was found."),
    );
  });

  it("reads GitHub repositories, changes and files", async () => {
    const api = "https://api.github.com/repos/owner/repo";
    web.set(api, () => Response.json({ full_name: "owner/repo" }));
    web.set(`${api}/commits/abc`, () => Response.json({ sha: "abc" }));
    web.set(`${api}/pulls/7`, () => Response.json({ number: 7, body: "x".repeat(13_000) }));
    web.set(`${api}/issues/8`, () => Response.json({ number: 8 }));
    web.set(`${api}/contents/README.md`, () =>
      Response.json({ type: "file", encoding: "base64", content: btoa("# Readme\n") }),
    );
    web.set(`${api}/contents`, () => Response.json([{ name: "src" }]));
    const call = await tools();
    const read = (url: string) => call("github_read", { url });
    await expect(read("https://github.com/owner/repo")).resolves.toMatchObject({
      content: [{ text: expect.stringContaining('"full_name": "owner/repo"') }],
    });
    await expect(read("https://github.com/owner/repo/commit/abc")).resolves.toMatchObject({
      content: [{ text: expect.stringContaining('"sha": "abc"') }],
    });
    await expect(read("https://github.com/owner/repo/pull/7")).resolves.toMatchObject({
      content: [{ text: expect.stringMatching(/\[\.\.\.truncated\]$/) }],
    });
    await expect(read("https://github.com/owner/repo/issues/8")).resolves.toMatchObject({
      content: [{ text: expect.stringContaining('"number": 8') }],
    });
    await expect(read("https://github.com/owner/repo/blob/main/README.md")).resolves.toMatchObject({
      content: [{ text: "# Readme" }],
    });
    await expect(read("https://github.com/owner/repo/tree/main")).resolves.toMatchObject({
      content: [{ text: expect.stringContaining('"name": "src"') }],
    });
    await expect(read("https://github.com/owner/repo/wiki")).resolves.toMatchObject(
      failure("invalid_input", "Unsupported GitHub URL."),
    );
    await expect(read("https://github.com/owner")).resolves.toMatchObject(
      failure("invalid_input", "GitHub URL is missing owner or repository."),
    );
    await expect(read("https://gitlab.com/owner/repo")).resolves.toMatchObject(
      failure("invalid_input", "Expected a github.com URL."),
    );
  });

  it("looks up docs and echoes visual specs", async () => {
    web.set(
      "https://context7.com/vercel/next.js/llms.txt",
      (incoming) => new Response(`docs for ${new URL(incoming.url).searchParams.get("topic")}`),
    );
    const call = await tools();
    for (const library of ["vercel/next.js", "/vercel/next.js"]) {
      await expect(call("lookup_docs", { library, topic: "routing" })).resolves.toMatchObject({
        content: [{ text: "docs for routing" }],
      });
    }
    const spec = { title: "Chart", code: "<div></div>" };
    for (const name of ["render_chart", "render_svg", "render_widget"]) {
      await expect(call(name, spec)).resolves.toMatchObject({ structuredContent: spec });
    }
    await expect(
      call("render_mermaid", { title: "Flow", code: "```mermaid\ngraph TD; A-->B\n```" }),
    ).resolves.toMatchObject({ structuredContent: { code: "graph TD; A-->B" } });
  });
});

describe("tool errors", () => {
  it("maps thrown values onto stable codes", () => {
    const known = new DomainError("timeout", "Late.");
    expect(normalizeDomainError(known)).toBe(known);
    expect(normalizeDomainError(new z.ZodError([])).message).toBe("Invalid input.");
    expect(normalizeDomainError("Thing not found").code).toBe("not_found");
    expect(normalizeDomainError(new Error("boom")).code).toBe("internal_failure");
  });

  it("stops reading a stream that grows past the limit", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("abcdef"));
        controller.close();
      },
    });
    await expect(readLimitedText(new Response(body), "Feed", 4)).rejects.toThrow(
      "Feed response exceeds the 4-byte limit.",
    );
    await expect(readLimitedText(new Response(null), "Feed")).resolves.toBe("");
  });
});

describe("external MCP endpoint", () => {
  const post = (headers: Record<string, string>) =>
    respond(mcpRoute, "/api/mcp", request("/api/mcp", { method: "POST", headers, body: "{}" }));

  it("requires an owner bearer token and refuses sessions", async () => {
    expect((await post({ "mcp-session-id": "s" })).status).toBe(400);
    const anonymous = await post({});
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("www-authenticate")).toContain(
      "https://memos.example.com/.well-known/oauth-protected-resource",
    );
    expect((await post({ authorization: "Bearer not-a-jwt" })).status).toBe(401);
    expect((await post({ authorization: `Bearer ${await accessToken("stranger")}` })).status).toBe(
      401,
    );
  });

  it("no event stream", async () => {
    const response = await respond(mcpStream, "/api/mcp", request("/api/mcp"));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });

  it("serves only the external tools to the owner", async () => {
    const connection = await connectMcp({
      url: "https://memos.example.com/api/mcp",
      headers: { authorization: `Bearer ${await accessToken(OWNER_ID)}` },
      fetch: async (input, init) => respond(mcpRoute, "/api/mcp", new Request(input, init)),
    });
    connections.push(connection);
    expect(connection.tools.map((tool) => tool.name)).not.toContain("update_memory");
    expect(connection.tools).toHaveLength(7);
  });
});
