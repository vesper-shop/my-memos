import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ISSUER, SESSION_COOKIE } from "#lib/server/account.ts";
import {
  cache,
  cookieJar,
  fakeFetch,
  OWNER_ID,
  request,
  requestEvent,
  resetCloudflare,
  web,
} from "./fixtures/cloudflare";
import { handle } from "../hooks.server";
import { GET as callbackRoute } from "../routes/auth/callback/+server";
import { GET as signInRoute } from "../routes/auth/sign-in/+server";
import { POST as signOutRoute } from "../routes/auth/sign-out/+server";

const signIn = async (path = "/auth/sign-in") => {
  const response = await signInRoute(requestEvent("/auth/sign-in", {}, request(path)));
  return new URL(String(response.headers.get("location")));
};

const finish = (query: string, cookies = cookieJar()) =>
  callbackRoute(
    requestEvent("/auth/callback", {}, request(`/auth/callback${query}`), null, cookies),
  );

const visitor = async (session: string) => {
  const event = requestEvent(
    "/chat",
    {},
    request("/chat"),
    null,
    cookieJar({ [SESSION_COOKIE]: session }),
  );
  await handle({ event, resolve: async () => new Response("page") });
  return event.locals.user;
};

const account = (sub: string) =>
  web.set(`${ISSUER}/oauth2/userinfo`, () =>
    Response.json({ sub, name: "Yiming", picture: "https://example.com/a.png" }),
  );

beforeEach(() => {
  resetCloudflare();
  vi.stubGlobal("fetch", fakeFetch);
  web.set(`${ISSUER}/oauth2/token`, async (incoming) =>
    new URLSearchParams(await incoming.text()).get("code") === "good"
      ? Response.json({ access_token: "token" })
      : new Response("invalid_grant", { status: 400 }),
  );
  account(OWNER_ID);
});

describe("owner sign-in", () => {
  it("session from sign-in to sign-out", async () => {
    const target = await signIn("/auth/sign-in?next=/archive");
    expect(target.searchParams.get("code_challenge_method")).toBe("S256");
    expect(target.searchParams.get("redirect_uri")).toBe("https://memos.example.com/auth/callback");
    const cookies = cookieJar();
    const back = `?code=good&state=${target.searchParams.get("state")}`;
    await expect(finish(back, cookies)).rejects.toMatchObject({
      status: 302,
      location: "/archive",
    });
    const session = String(cookies.get(SESSION_COOKIE));
    await expect(visitor(session)).resolves.toEqual({
      name: "Yiming",
      image: "https://example.com/a.png",
    });
    await expect(finish(back)).rejects.toThrow();

    await signOutRoute(
      requestEvent(
        "/auth/sign-out",
        {},
        request("/auth/sign-out", { method: "POST" }),
        null,
        cookies,
      ),
    );
    expect(cookies.getAll()).toEqual([]);
    await expect(visitor(session)).resolves.toBeNull();
  });

  it("refused accounts, codes and states", async () => {
    const state = async () => (await signIn()).searchParams.get("state");
    await expect(finish("?error=access_denied")).rejects.toMatchObject({ status: 400 });
    await expect(finish("?code=good&state=unknown")).rejects.toThrow();
    await expect(finish(`?code=bad&state=${await state()}`)).rejects.toThrow("invalid_grant");
    account("stranger");
    await expect(finish(`?code=good&state=${await state()}`)).rejects.toThrow("does not own");
    expect([...cache.values.keys()]).toEqual([]);
  });

  it("return paths on this site only", async () => {
    for (const next of ["https://evil.example", "//evil.example"]) {
      const target = await signIn(`/auth/sign-in?next=${encodeURIComponent(next)}`);
      await expect(
        finish(`?code=good&state=${target.searchParams.get("state")}`),
      ).rejects.toMatchObject({ location: "/" });
    }
  });
});
