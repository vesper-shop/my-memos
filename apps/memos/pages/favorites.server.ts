import { env } from "cloudflare:workers";
import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import {
  isMemoSearchWithinLimit,
  isValidMemoDate,
  loadMemos,
  NO_MEMO_FILTERS,
  queryMemos,
} from "#lib/server/memos/index.ts";
import { parsePageFilters } from "#lib/server/filters.ts";
import { pageHead } from "#lib/server/head.ts";

const PAGE_LIMIT = 25;

export const loader = defineHandler(async (c) => {
  if (!c.get("shared").user) return c.redirect("/");

  const filters = parsePageFilters(new URL(c.req.url));
  if (!isMemoSearchWithinLimit(filters.search)) {
    throw new HTTPException(400, { message: "Search query is too long." });
  }
  if (filters.date && !isValidMemoDate(filters.date)) {
    throw new HTTPException(400, { message: "Invalid date filter." });
  }

  const { memos, nextCursor } = queryMemos(await loadMemos(env), {
    ...NO_MEMO_FILTERS,
    favoritesOnly: true,
    date: filters.date || null,
    tags: filters.tags,
    limit: PAGE_LIMIT,
  });

  return { memos, nextCursor, filters };
});

export type Props = InferProps<typeof loader>;

export const head = defineHead<Props>((c) => pageHead(c.req.url));
