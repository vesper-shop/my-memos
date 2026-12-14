import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import type { ChatMessage } from "#lib/chat/types.ts";
import type { Owner } from "#lib/server/account.ts";
import { loadPromptMemory } from "#lib/server/chat/prompt-cache.ts";
import { POST as chatRoute } from "../routes/api/chat/+server";
import {
  entry,
  fakeFetch,
  files,
  OWNER,
  request,
  requestEvent,
  resetCloudflare,
  vesper,
  web,
} from "./fixtures/cloudflare";

const GATEWAY =
  "https://gateway.ai.cloudflare.com/v1/account/default/custom-opencode/v1/chat/completions";
const completionSchema = z.object({
  messages: z.array(z.object({ role: z.string() })),
});

const sse = (...chunks: object[]) =>
  new Response(
    [...chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`), "data: [DONE]\n\n"].join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
const delta = (fields: object, finish: string | null = null) => ({
  id: "c1",
  object: "chat.completion.chunk",
  created: 1,
  model: "deepseek-v4.1-flash",
  choices: [{ index: 0, delta: fields, finish_reason: finish }],
});

const history: ChatMessage[] = [
  { id: "u0", role: "user", parts: [{ type: "text", text: "Earlier" }] },
  {
    id: "a0",
    role: "assistant",
    steps: [
      {
        parts: [
          { type: "text", text: "Looking" },
          { type: "tool", state: "input-available", toolCallId: "x", toolName: "a", input: {} },
          {
            type: "tool",
            state: "output-available",
            toolCallId: "t0",
            toolName: "list_tags",
            input: {},
            output: { tags: [] },
          },
          {
            type: "tool",
            state: "output-error",
            toolCallId: "t1",
            toolName: "get_memo",
            input: { id: "x" },
            errorText: "not_found",
          },
        ],
      },
      { parts: [{ type: "text", text: "" }] },
    ],
  },
];

const post = async (body: string, user: Owner | null = OWNER) => {
  const response = await chatRoute(
    requestEvent("/api/chat", {}, request("/api/chat", { method: "POST", body }), user),
  );
  return { response, events: (await response.text()).split("\n").filter(Boolean) };
};
const send = (body: object, user: Owner | null = OWNER) => post(JSON.stringify(body), user);

const question = (text: string): ChatMessage => ({
  id: "u1",
  role: "user",
  parts: [{ type: "text", text }],
});

beforeEach(() => {
  resetCloudflare();
  vi.stubGlobal("fetch", fakeFetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vesper.entries = [entry(1, { tags: ["life"] })];
});

describe("chat endpoint", () => {
  it("rejects visitors and malformed transcripts", async () => {
    expect((await send({ messages: [] }, null)).response.status).toBe(401);
    expect((await post("not json")).response.status).toBe(400);
    expect((await send({ messages: [] })).response.status).toBe(400);
  });

  it("streams an agent turn that calls memo tools", async () => {
    const turns: string[][] = [];
    web.set(GATEWAY, async (incoming) => {
      const body = completionSchema.parse(await incoming.json());
      turns.push(body.messages.map((message) => message.role));
      return turns.length === 1
        ? sse(
            delta({ role: "assistant", content: "Checking. " }),
            delta({
              tool_calls: [
                {
                  index: 0,
                  id: "call-1",
                  type: "function",
                  function: { name: "list_tags", arguments: "{}" },
                },
              ],
            }),
            delta({}, "tool_calls"),
          )
        : sse(delta({ role: "assistant", content: "You use #life." }), delta({}, "stop"));
    });
    const { response, events } = await send({ messages: [...history, question("Tags?")] });
    expect(response.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(events.map((line) => JSON.parse(line))).toEqual([
      { type: "assistant-step" },
      { type: "text-delta", delta: "Checking. " },
      { type: "tool-input", toolCallId: "call-1", toolName: "list_tags", input: {} },
      {
        type: "tool-output",
        toolCallId: "call-1",
        output: { tags: [{ name: "life", count: 1 }] },
      },
      { type: "assistant-step" },
      { type: "text-delta", delta: "You use #life." },
      { type: "finish" },
    ]);
    expect(turns[0]).toEqual(["system", "user", "assistant", "tool", "tool", "user"]);
  });

  it("reports model failures without leaking details", async () => {
    web.set(GATEWAY, () => new Response("down", { status: 500 }));
    files.seed("agent/PROMPT.md", "Be brief.");
    files.seed("agent/MEMORY.md", "- Likes tea");
    const { events } = await send({ messages: [question("Hi")] });
    expect(events.at(-1)).toBe(
      JSON.stringify({ type: "error", message: "The assistant request failed." }),
    );
  });
});

describe("prompt memory", () => {
  it("revalidates cached files by etag", async () => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000);
    files.seed("agent/PROMPT.md", "One");
    await expect(loadPromptMemory(env.MEMOS_BUCKET)).resolves.toMatchObject({ prompt: "One" });
    files.seed("agent/PROMPT.md", "Two");
    await expect(loadPromptMemory(env.MEMOS_BUCKET)).resolves.toMatchObject({ prompt: "One" });
    vi.advanceTimersByTime(31_000);
    await expect(loadPromptMemory(env.MEMOS_BUCKET)).resolves.toMatchObject({ prompt: "Two" });
    vi.advanceTimersByTime(31_000);
    await expect(loadPromptMemory(env.MEMOS_BUCKET)).resolves.toMatchObject({ prompt: "Two" });
    vi.useRealTimers();
  });
});
