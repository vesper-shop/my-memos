import { env } from "cloudflare:workers";
import { error } from "@sveltejs/kit";
import { discoveryResponse, memoUrl, siteOrigin } from "#lib/server/discovery/index.ts";
import { getMemo } from "#lib/server/memos/index.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params }) => {
  const memo = await getMemo(env, params.id);
  if (!memo || memo.visibility === "private" || memo.archived) error(404, "Memo not found.");
  const response = discoveryResponse(memo.content, "text/markdown; charset=utf-8");
  response.headers.set("Link", `<${memoUrl(siteOrigin(), memo.id)}>; rel="canonical"`);
  return response;
};
