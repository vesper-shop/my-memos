import type { Tool } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vite-plus/test";
import type { McpToolClient } from "../types";
import { connectMcp, toPiTool } from "../mcp";

const schema: Tool["inputSchema"] = { type: "object", properties: { value: { type: "string" } } };

function mcpTool(name: string, readOnlyHint = true): Tool {
  return {
    name,
    description: `${name} description`,
    inputSchema: schema,
    annotations: { readOnlyHint },
  };
}

describe("MCP to pi tool adapter", () => {
  it("uses MCP annotations for sequential writes and parallel reads", () => {
    const client: McpToolClient = { callTool: vi.fn() };
    expect(toPiTool(client, mcpTool("create_memo", false)).executionMode).toBe("sequential");
    expect(toPiTool(client, mcpTool("search_memos")).executionMode).toBe("parallel");
  });

  it("propagates cancellation and structured output", async () => {
    const callTool = vi.fn().mockResolvedValue({
      content: [{ type: "text", text: "done" }],
      structuredContent: { ok: true },
    });
    const client: McpToolClient = { callTool };
    const tool = toPiTool(client, mcpTool("search_memos"));
    const controller = new AbortController();
    const result = await tool.execute("call-1", { value: "x" }, controller.signal);

    expect(callTool).toHaveBeenCalledWith(
      { name: "search_memos", arguments: { value: "x" } },
      expect.objectContaining({ signal: controller.signal }),
    );
    expect(result.details).toEqual({ ok: true });
  });

  it("turns MCP error results into thrown tool failures", async () => {
    const client: McpToolClient = {
      callTool: vi.fn().mockResolvedValue({
        isError: true,
        content: [{ type: "text", text: "not_found: missing" }],
      }),
    };
    const tool = toPiTool(client, mcpTool("search_memos"));
    await expect(tool.execute("call-1", {}, new AbortController().signal)).rejects.toThrow(
      "not_found: missing",
    );
  });

  it("maps images, other content and structured-only results", async () => {
    const client: McpToolClient = {
      callTool: vi
        .fn()
        .mockResolvedValueOnce({
          content: [
            { type: "image", data: "AAAA", mimeType: "image/png" },
            { type: "resource_link", uri: "https://example.test/a", name: "a" },
          ],
        })
        .mockResolvedValueOnce({ content: [], structuredContent: { total: 2 } }),
    };
    const tool = toPiTool(client, mcpTool("render"));
    await expect(tool.execute("1", {}, new AbortController().signal)).resolves.toMatchObject({
      content: [
        { type: "image", data: "AAAA", mimeType: "image/png" },
        { type: "text", text: expect.stringContaining('"uri":"https://example.test/a"') },
      ],
    });
    await expect(tool.execute("2", {}, new AbortController().signal)).resolves.toMatchObject({
      content: [{ type: "text", text: '{"total":2}' }],
      details: { total: 2 },
    });
  });

  it("closes the client when the server cannot be reached", async () => {
    await expect(
      connectMcp({
        url: "https://mcp.test/api/mcp",
        headers: { authorization: "Bearer key" },
        fetch: async () => new Response("down", { status: 503 }),
      }),
    ).rejects.toThrow();
  });
});
