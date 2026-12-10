import type { AgentEvent, AgentMessage } from "@earendil-works/pi-agent-core";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createOpenAICompatibleModel } from "../model";
import { runAgent } from "../runtime";
import type { RunAgentOptions } from "../types";

const messages: AgentMessage[] = [{ role: "user", content: "hello", timestamp: 1 }];
const options: RunAgentOptions = {
  systemPrompt: "system",
  model: createOpenAICompatibleModel({ id: "model", baseUrl: "https://example.test/v1/" }),
  messages,
  tools: [],
};

const reply = (text: string) =>
  new Response(
    [
      {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "model",
        choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: null }],
      },
      {
        id: "c1",
        object: "chat.completion.chunk",
        created: 1,
        model: "model",
        choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      },
    ]
      .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
      .concat("data: [DONE]\n\n")
      .join(""),
    { headers: { "content-type": "text/event-stream" } },
  );

const requests: Request[] = [];

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      requests.push(new Request(input, init));
      return reply("Hi there");
    }),
  );
});

describe("pi Agent runtime", () => {
  it("runs one turn against an OpenAI-compatible endpoint", async () => {
    const events: AgentEvent["type"][] = [];
    const result = await runAgent({
      ...options,
      apiKey: "key",
      onEvent: (event) => {
        events.push(event.type);
      },
    });
    expect(result.at(-1)).toMatchObject({
      role: "assistant",
      content: [{ type: "text", text: "Hi there" }],
    });
    expect(events).toContain("agent_end");
    expect(requests[0].url).toBe("https://example.test/v1/chat/completions");
    expect(requests[0].headers.get("authorization")).toBe("Bearer key");
  });

  it("sends gateway-only authentication headers", async () => {
    await runAgent({
      ...options,
      headers: { "cf-aig-authorization": "Bearer gateway-token", Authorization: null },
    });
    expect(requests[0].headers.get("cf-aig-authorization")).toBe("Bearer gateway-token");
    expect(requests[0].headers.has("authorization")).toBe(false);
  });

  it("fails runs that were aborted or ended in a provider error", async () => {
    const controller = new AbortController();
    controller.abort(new Error("client disconnected"));
    await expect(runAgent({ ...options, signal: controller.signal })).rejects.toThrow(
      "client disconnected",
    );
    const silent = new AbortController();
    silent.abort("gone");
    await expect(runAgent({ ...options, signal: silent.signal })).rejects.toThrow(
      "Agent run aborted.",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: { message: "provider failed" } }, { status: 500 })),
    );
    await expect(runAgent({ ...options, apiKey: "key" })).rejects.toThrow("provider failed");
  });
});
