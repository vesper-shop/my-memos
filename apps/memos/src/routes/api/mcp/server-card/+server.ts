import env from "#env";
import { MCP_SERVER_INFO } from "#lib/server/mcp/info.ts";
import { SITE_NAME } from "#lib/site.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = () =>
  Response.json(
    {
      $schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
      name: `ee.kawa.memos/${MCP_SERVER_INFO.name}`,
      version: MCP_SERVER_INFO.version,
      title: SITE_NAME,
      description: "Read, search and manage memos. Only the site owner can sign in.",
      websiteUrl: env.SITE_URL,
      repository: { url: "https://github.com/vesper-shop/my-memos", source: "github" },
      remotes: [{ type: "streamable-http", url: `${env.SITE_URL}/api/mcp` }],
    },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=3600",
        "Content-Type": "application/mcp-server-card+json",
      },
    },
  );
