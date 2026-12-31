import { env } from "cloudflare:workers";
import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import {
  countMemoStats,
  countTags,
  isMemoSearchWithinLimit,
  isValidMemoDate,
  listMemoActivity,
  loadMemos,
  NO_MEMO_FILTERS,
  queryMemos,
} from "#lib/server/memos/index.ts";
import { parsePageFilters } from "#lib/server/filters.ts";
import { pageHead } from "#lib/server/head.ts";
import { SITE_AUTHOR, SITE_DESCRIPTION, SITE_NAME } from "#lib/site.ts";

const PAGE_LIMIT = 25;
const ACTIVITY_WEEKS = 14;

function activitySince(): string {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(today);
  start.setUTCDate(today.getUTCDate() - today.getUTCDay() - (ACTIVITY_WEEKS - 1) * 7);
  return start.toISOString();
}

export const loader = defineHandler(async (c) => {
  c.header(
    "Link",
    [
      '</.well-known/api-catalog>; rel="api-catalog"',
      '</api/openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
      '<https://github.com/vesper-shop/my-memos/blob/main/docs/ARCHITECTURE.md#external-memo-integrations>; rel="service-doc"; type="text/html"',
      '</.well-known/ai-catalog.json>; rel="ai-catalog"',
      '</llms.txt>; rel="describedby"; type="text/plain"',
    ].join(", "),
  );
  const filters = parsePageFilters(new URL(c.req.url));
  if (!isMemoSearchWithinLimit(filters.search)) {
    throw new HTTPException(400, { message: "Search query is too long." });
  }
  if (filters.date && !isValidMemoDate(filters.date)) {
    throw new HTTPException(400, { message: "Invalid date filter." });
  }
  const publicOnly = !c.get("shared").user || filters.viewAsPublic;
  const sortByUpdated = filters.sortByUpdated;

  const today = new Date().toISOString().slice(0, 10);

  const all = await loadMemos(env);
  const { memos, nextCursor } = queryMemos(all, {
    ...NO_MEMO_FILTERS,
    search: filters.search || null,
    date: filters.date || null,
    tags: filters.tags,
    publicOnly,
    sortByUpdated,
    limit: PAGE_LIMIT,
  });

  return {
    memos,
    nextCursor,
    activity: listMemoActivity(all, publicOnly, activitySince()),
    memoStats: countMemoStats(all, today, publicOnly),
    tags: countTags(all, publicOnly),
    filters,
  };
});

export type Props = InferProps<typeof loader>;

export const head = defineHead<Props>((c) =>
  pageHead(c.req.url, {
    image: new URL("/og.png", c.req.url).href,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      url: new URL("/", c.req.url).href,
      author: SITE_AUTHOR,
    },
  }),
);
