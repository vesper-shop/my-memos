import { defineHandler } from "void";
import { env } from "cloudflare:workers";
import { isOwnerRequest } from "#lib/server/oauth.ts";
import { listTagCounts } from "#lib/server/memos/index.ts";

export const GET = defineHandler(async (c) => {
  if (!(await isOwnerRequest(c.req.raw, c.get("shared").user))) {
    return Response.json(
      { error: "Unauthorized." },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  return Response.json({ tags: await listTagCounts(env) });
});
