import { env } from "cloudflare:workers";
import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { memoSummary, memoTitle, memoUrl, siteOrigin } from "#lib/server/discovery/index.ts";
import { pageHead } from "#lib/server/head.ts";
import { getMemo, memoParams } from "#lib/server/memos/index.ts";
import { SITE_AUTHOR, SITE_NAME } from "#lib/site.ts";

export const loader = defineHandler.withValidator({ params: memoParams })(async (c, { params }) => {
  const memo = await getMemo(env, params.id);
  if (!memo || (memo.visibility === "private" && !c.get("shared").user)) {
    throw new HTTPException(404, { message: "Memo not found." });
  }
  return { memo };
});

export type Props = InferProps<typeof loader>;

export const head = defineHead<Props>((c, { memo }) => {
  if (memo.visibility === "private" || memo.archived) {
    return pageHead(c.req.url, { robots: "noindex, nofollow" });
  }

  const origin = siteOrigin();
  const canonical = memoUrl(origin, memo.id);
  const description = memoSummary(memo.content);
  const title = memoTitle(memo.content);
  const imageVersion = encodeURIComponent(memo.updatedAt);
  const image = new URL(`/api/memos/${memo.id}/og?v=${imageVersion}`, origin).href;

  return pageHead(c.req.url, {
    title,
    description,
    canonical,
    image,
    article: { published: memo.createdAt, modified: memo.updatedAt },
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "SocialMediaPosting",
      headline: title,
      description,
      url: canonical,
      mainEntityOfPage: canonical,
      datePublished: memo.createdAt,
      dateModified: memo.updatedAt,
      author: SITE_AUTHOR,
      keywords: memo.tags,
      image,
      articleBody: memo.content,
      isPartOf: { "@type": "WebSite", name: SITE_NAME, url: new URL("/", origin).href },
    },
  });
});
