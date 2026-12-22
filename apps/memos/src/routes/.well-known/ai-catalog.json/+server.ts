import env from "#env";
import { MCP_SERVER_INFO } from "#lib/server/mcp/info.ts";
import { SITE_NAME } from "#lib/site.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = () =>
  Response.json(
    {
      specVersion: "0.9",
      entries: [
        {
          identifier: `urn:air:${new URL(env.SITE_URL).hostname}:${MCP_SERVER_INFO.name}:mcp`,
          displayName: SITE_NAME,
          type: "application/mcp-server-card+json",
          url: `${env.SITE_URL}/api/mcp/server-card`,
        },
      ],
    },
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=3600",
        "Content-Type": "application/ai-catalog+json",
      },
    },
  );
