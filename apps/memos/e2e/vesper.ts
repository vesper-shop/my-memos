/** Preloaded into the dev server: answers for Vesper and my-auth, so nothing leaves the machine. */
const HOUR = 3_600_000;

const document = (index: number, meta: object, body: string) => ({
  meta: {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    occurred: new Date(Date.now() - index * HOUR).toISOString(),
    visibility: "public",
    pinned: null,
    favorite: null,
    archived: null,
    tags: [],
    photos: [],
    ...meta,
  },
  body,
});

const all = [
  document(1, { tags: ["harbour"] }, "The **harbour** lights came on early.\n\n#harbour"),
  document(2, { visibility: "private" }, "A private note"),
  ...Array.from({ length: 30 }, (_, index) => document(index + 3, {}, `Walk number ${index + 1}`)),
];
const archive = [document(40, { archived: new Date().toISOString() }, "An archived memo")];

const { fetch } = globalThis;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return fetch(input, init);
  if (url.pathname === "/api/entries/documents")
    return Response.json({
      documents: url.searchParams.get("in") === "archive" ? archive : all,
      next: null,
    });
  if (url.pathname === "/api/auth/oauth2/token") return Response.json({ access_token: "test" });
  if (url.pathname === "/api/auth/oauth2/userinfo")
    return Response.json({ sub: "H28WOLHjZncQc43RDsdqapZN1CuP5war", name: "Yiming" });
  return new Response(`Unexpected ${url.href}`, { status: 599 });
};
