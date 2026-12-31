import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { ISSUER } from "#lib/server/account.ts";
import {
  cache,
  respond,
  fakeFetch,
  OWNER_ID,
  request,
  resetCloudflare,
  visit,
  web,
} from "./fixtures/cloudflare";
import session from "../../middleware/03.session";
import { GET as callbackRoute } from "../../routes/auth/callback";
import { GET as signInRoute } from "../../routes/auth/sign-in";
import { POST as signOutRoute } from "../../routes/auth/sign-out";

const signIn = async (path = "/auth/sign-in") => {
  const response = await respond(signInRoute, "/auth/sign-in", request(path));
  return new URL(String(response.headers.get("location")));
};

const finish = (query: string) =>
  respond(callbackRoute, "/auth/callback", request(`/auth/callback${query}`));

const visitor = async (cookie: string) => {
  const response = await visit(session, request("/chat", { headers: { cookie } }));
  return z.object({ shared: z.json() }).parse(await response.json()).shared;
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
    const back = `?code=good&state=${target.searchParams.get("state")}`;
    const signedIn = await finish(back);
    expect(signedIn.status).toBe(302);
    expect(signedIn.headers.get("location")).toBe("https://memos.example.com/archive");
    const setCookie = String(signedIn.headers.get("set-cookie"));
    expect(setCookie).toMatch(/HttpOnly; Secure; SameSite=Lax$/);
    const [cookie] = setCookie.split(";");
    await expect(visitor(cookie)).resolves.toEqual({
      user: { name: "Yiming", image: "https://example.com/a.png" },
    });
    await expect(finish(back)).rejects.toThrow();

    const signedOut = await respond(
      signOutRoute,
      "/auth/sign-out",
      request("/auth/sign-out", { method: "POST", headers: { cookie } }),
    );
    expect(signedOut.headers.get("set-cookie")).toContain("Max-Age=0");
    await expect(visitor(cookie)).resolves.toEqual({ user: null });
  });

  it("refused accounts, codes and states", async () => {
    const state = async () => (await signIn()).searchParams.get("state");
    expect((await finish("?error=access_denied")).status).toBe(400);
    await expect(finish("?code=good&state=unknown")).rejects.toThrow();
    await expect(finish(`?code=bad&state=${await state()}`)).rejects.toThrow("invalid_grant");
    account("stranger");
    await expect(finish(`?code=good&state=${await state()}`)).rejects.toThrow("does not own");
    expect([...cache.values.keys()]).toEqual([]);
  });

  it("return paths on this site only", async () => {
    for (const next of ["https://evil.example", "//evil.example"]) {
      const target = await signIn(`/auth/sign-in?next=${encodeURIComponent(next)}`);
      const signedIn = await finish(`?code=good&state=${target.searchParams.get("state")}`);
      expect(signedIn.headers.get("location")).toBe("https://memos.example.com/");
    }
  });
});
