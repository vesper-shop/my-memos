import type { HeadConfig } from "void";
import { SITE_DESCRIPTION, SITE_NAME } from "#lib/site.ts";

interface PageMeta {
  title: string | null;
  description: string;
  canonical: string | null;
  image: string | null;
  robots: string | null;
  article: { published: string; modified: string } | null;
  jsonLd: object | null;
}

const DEFAULTS: PageMeta = {
  title: null,
  description: SITE_DESCRIPTION,
  canonical: null,
  image: null,
  robots: null,
  article: null,
  jsonLd: null,
};

export function pageHead(requestUrl: string, fields: Partial<PageMeta> = {}): HeadConfig {
  const page = { ...DEFAULTS, ...fields };
  const { origin, pathname } = new URL(requestUrl);
  const url = page.canonical || `${origin}${pathname}`;
  const title = page.title ? `${page.title} — ${SITE_NAME}` : SITE_NAME;
  const alt = page.title || SITE_NAME;

  return {
    title,
    link: page.robots ? [] : [{ rel: "canonical", href: url }],
    meta: [
      { property: "og:url", content: url },
      { property: "og:title", content: title },
      { property: "og:type", content: page.article ? "article" : "website" },
      { property: "og:description", content: page.description },
      { name: "description", content: page.description },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: page.description },
      ...(page.image
        ? [
            { property: "og:image", content: page.image },
            { property: "og:image:secure_url", content: page.image },
            { property: "og:image:type", content: "image/png" },
            { property: "og:image:alt", content: alt },
            { property: "og:image:width", content: "1200" },
            { property: "og:image:height", content: "630" },
            { name: "twitter:image", content: page.image },
            { name: "twitter:image:alt", content: alt },
          ]
        : []),
      ...(page.article
        ? [
            { property: "article:published_time", content: page.article.published },
            { property: "article:modified_time", content: page.article.modified },
          ]
        : []),
      ...(page.robots ? [{ name: "robots", content: page.robots }] : []),
    ],
    script: page.jsonLd
      ? [
          {
            type: "application/ld+json",
            innerHTML: JSON.stringify(page.jsonLd).replaceAll("<", "\\u003c"),
          },
        ]
      : [],
  };
}
