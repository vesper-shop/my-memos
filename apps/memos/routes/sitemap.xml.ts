import { defineHandler } from "void";
import { env } from "cloudflare:workers";
import { listPublicMemos } from "#lib/server/memos/index.ts";
import {
  DISCOVERY_MEMO_LIMIT,
  createSitemap,
  discoveryResponse,
  siteOrigin,
} from "#lib/server/discovery/index.ts";

export const GET = defineHandler(async () => {
  const memos = await listPublicMemos(env, DISCOVERY_MEMO_LIMIT);
  return discoveryResponse(createSitemap(memos, siteOrigin()), "application/xml; charset=utf-8");
});
