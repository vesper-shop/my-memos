import { defineHandler } from "void";
import env from "#env";

export const GET = defineHandler(() => {
  const origin = env.SITE_URL;
  return Response.json(
    {
      linkset: [
        {
          anchor: `${origin}/api`,
          "service-desc": [
            { href: `${origin}/api/openapi.json`, type: "application/vnd.oai.openapi+json" },
          ],
          "service-doc": [
            {
              href: "https://github.com/vesper-shop/my-memos/blob/main/docs/ARCHITECTURE.md#external-memo-integrations",
              type: "text/html",
            },
          ],
        },
      ],
    },
    {
      headers: {
        "Content-Type":
          'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
        Link: '</.well-known/api-catalog>; rel="api-catalog"',
      },
    },
  );
});
