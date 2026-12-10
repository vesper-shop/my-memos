import type { Cookies } from "@sveltejs/kit";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  cache,
  cookieJar,
  fakeFetch,
  OWNER,
  request,
  requestEvent,
  resetCloudflare,
  vesper,
} from "./fixtures/cloudflare";

import { handle } from "../hooks.server";
import { GET as callbackRoute } from "../routes/auth/callback/+server";
import { GET as signIn } from "../routes/auth/sign-in/+server";
import { POST as signOut } from "../routes/auth/sign-out/+server";
import { isOwnerRequest } from "#lib/server/oauth.ts";
import {
  authorize,
  callback,
  isOwner,
  isSession,
  loadProfile,
  SESSION_COOKIE,
  vesperFetch,
  VesperError,
} from "#lib/server/vesper.ts";

const REDIRECT = "https://memos.example.com/auth/callback";

beforeEach(() => {
  resetCloudflare();
  vi.stubGlobal("fetch", fakeFetch);
});

async function startSignIn(next = "/archive") {
  const target = new URL(await authorize(env, REDIRECT, next));
  const state = target.searchParams.get("state");
  if (!state) throw new Error("Expected an OAuth state.");
  return { target, state };
}

describe("Vesper sign-in", () => {
  it("registers one PKCE client and signs the owner in", async () => {
    const { target, state } = await startSignIn();
    expect(target.origin + target.pathname).toBe("https://noted-this.date/api/auth/authorize");
    expect(target.searchParams.get("code_challenge_method")).toBe("S256");
    expect(target.searchParams.get("client_id")).toBe("client-1");

    const { session, next } = await callback(env, REDIRECT, "owner", state);
    expect(next).toBe("/archive");
    await expect(isSession(env, session)).resolves.toBe(true);
    await expect(loadProfile(env)).resolves.toEqual({
      name: "owner",
      email: "@owner",
      image: null,
      href: "https://owner.noted-this.date/",
    });

    await startSignIn();
    expect(vesper.registrations).toBe(1);
    await authorize(env, "https://other.example.com/auth/callback", "/");
    expect(vesper.registrations).toBe(2);
  });

  it("rejects other workspaces, failed exchanges and reused states", async () => {
    const stranger = await startSignIn();
    await expect(callback(env, REDIRECT, "stranger", stranger.state)).rejects.toThrow(
      "not the one this site belongs to",
    );
    await expect(callback(env, REDIRECT, "owner", stranger.state)).rejects.toThrow();
    const failed = await startSignIn();
    await expect(callback(env, REDIRECT, "bad", failed.state)).rejects.toBeInstanceOf(VesperError);
    const missing = await startSignIn();
    await expect(callback(env, REDIRECT, "nobody", missing.state)).rejects.toThrow(VesperError);
  });

  it("refuses sign-in when the site token no longer resolves a workspace", async () => {
    env.VESPER_TOKEN = "revoked";
    const { state } = await startSignIn();
    await expect(callback(env, REDIRECT, "owner", state)).rejects.toThrow(VesperError);
    await expect(loadProfile(env)).resolves.toBeNull();
  });

  it("caches bearer ownership decisions", async () => {
    await expect(isOwner(env, "owner-token")).resolves.toBe(true);
    await expect(isOwner(env, "stranger-token")).resolves.toBe(false);
    await expect(isOwner(env, "unknown-token")).resolves.toBe(false);
    vesper.tokens.delete("owner-token");
    await expect(isOwner(env, "owner-token")).resolves.toBe(true);
    const stranger = request("/api/memos", { headers: { authorization: "Bearer stranger-token" } });
    await expect(isOwnerRequest(stranger, OWNER)).resolves.toBe(false);
  });

  it("reports Vesper API failures with their status", async () => {
    await expect(vesperFetch(env, "/api/nothing")).rejects.toThrow("/api/nothing: 404 missing");
    await expect(vesperFetch(env, "/api/workspace")).resolves.toHaveProperty("ok", true);
  });
});

describe("auth routes", () => {
  it("sends visitors to Vesper with a safe return path", async () => {
    for (const [next, expected] of [
      ["/favorites", "/favorites"],
      ["//evil.example", "/"],
      ["https://evil.example", "/"],
    ]) {
      const response = await signIn(
        requestEvent(
          "/auth/sign-in",
          {},
          request(`/auth/sign-in?next=${encodeURIComponent(next)}`),
        ),
      );
      expect(response.status).toBe(302);
      const state = new URL(String(response.headers.get("location"))).searchParams.get("state");
      expect(cache.values.get(`vesper:pending:${state}`)).toMatchObject({
        value: expect.stringContaining(`"next":"${expected}"`),
      });
    }
    const bare = await signIn(requestEvent("/auth/sign-in", {}, request("/auth/sign-in")));
    expect(bare.status).toBe(302);
  });

  it("stores the session cookie and redirects after the callback", async () => {
    const { state } = await startSignIn("/chat");
    const cookies = cookieJar();
    const callbackEvent = (path: string) =>
      requestEvent("/auth/callback", {}, request(path), null, cookies);
    await expect(
      callbackRoute(callbackEvent(`/auth/callback?code=owner&state=${state}`)),
    ).rejects.toMatchObject({ status: 302, location: "/chat" });
    const session = cookies.get(SESSION_COOKIE);
    if (!session) throw new Error("Expected a session cookie.");
    await expect(isSession(env, session)).resolves.toBe(true);

    await expect(
      callbackRoute(callbackEvent("/auth/callback?error=access_denied")),
    ).rejects.toMatchObject({ status: 400, body: { message: "access_denied" } });
    await expect(callbackRoute(callbackEvent("/auth/callback?code=x"))).rejects.toMatchObject({
      status: 400,
      body: { message: "Missing code." },
    });

    const signOutEvent = (jar: Cookies) =>
      requestEvent("/auth/sign-out", {}, request("/auth/sign-out", { method: "POST" }), null, jar);
    await expect((await signOut(signOutEvent(cookies))).json()).resolves.toEqual({
      signedOut: true,
    });
    await expect(isSession(env, session)).resolves.toBe(false);
    expect((await signOut(signOutEvent(cookieJar()))).status).toBe(200);
  });

  it("resolves the owner profile for each request", async () => {
    const resolve = vi.fn(async () => new Response("ok"));
    const favicon = await handle({
      event: requestEvent("/", {}, request("/favicon.ico")),
      resolve,
    });
    expect(favicon.headers.get("location")).toBe("https://memos.example.com/favicon.png");

    const { state } = await startSignIn();
    const { session } = await callback(env, REDIRECT, "owner", state);
    const signedIn = requestEvent(
      "/",
      {},
      request("/"),
      null,
      cookieJar({ [SESSION_COOKIE]: session }),
    );
    await handle({ event: signedIn, resolve });
    expect(signedIn.locals.user).toMatchObject({ name: "owner" });

    const visitor = requestEvent("/", {}, request("/"));
    await handle({ event: visitor, resolve });
    expect(visitor.locals.user).toBeNull();
  });
});
