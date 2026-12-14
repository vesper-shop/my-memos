import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import type { AppEnv } from "#lib/server/types.ts";

export const ISSUER = "https://auth.yiming1234.cn/api/auth";
export const RESOURCE = "https://memos.kawa.ee";
export const SESSION_COOKIE = "memos_session";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const CLIENT_ID = "memos";
const SCOPE = "openid profile";
const PROFILE_KEY = "account:profile";
const HEADERS = { "user-agent": "my-memos" };

export interface Owner {
  name: string;
  image: string | null;
}

const pendingSchema = z.object({ verifier: z.string(), next: z.string() });
const tokenSchema = z.object({ access_token: z.string() });
const userSchema = z.object({ sub: z.string(), name: z.string(), picture: z.string().nullish() });
const ownerSchema = z.object({ name: z.string(), image: z.string().nullable() });

export class AccountError extends Error {}

async function read<S extends z.ZodType>(schema: S, response: Response): Promise<z.output<S>> {
  if (!response.ok)
    throw new AccountError(`${response.status} ${(await response.text()).slice(0, 200)}`);
  return schema.parse(await response.json());
}

const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function authorize(env: AppEnv, redirectUri: string, next: string) {
  const state = random();
  const verifier = random();
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  await env.MEMOS_CACHE.put(`account:pending:${state}`, JSON.stringify({ verifier, next }), {
    expirationTtl: 600,
  });
  const url = new URL(`${ISSUER}/oauth2/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    scope: SCOPE,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export async function callback(env: AppEnv, redirectUri: string, code: string, state: string) {
  const pending = pendingSchema.parse(
    await env.MEMOS_CACHE.get(`account:pending:${state}`, "json"),
  );
  await env.MEMOS_CACHE.delete(`account:pending:${state}`);
  const tokens = await read(
    tokenSchema,
    await fetch(`${ISSUER}/oauth2/token`, {
      method: "POST",
      headers: { ...HEADERS, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        client_id: CLIENT_ID,
        code_verifier: pending.verifier,
      }),
    }),
  );
  const me = await read(
    userSchema,
    await fetch(`${ISSUER}/oauth2/userinfo`, {
      headers: { ...HEADERS, authorization: `Bearer ${tokens.access_token}` },
    }),
  );
  if (me.sub !== env.OWNER_ID) throw new AccountError("This account does not own this site.");
  const owner: Owner = { name: me.name, image: me.picture ?? null };
  await env.MEMOS_CACHE.put(PROFILE_KEY, JSON.stringify(owner));
  const session = random();
  await env.MEMOS_CACHE.put(`session:${session}`, "owner", { expirationTtl: SESSION_SECONDS });
  return { session, next: pending.next };
}

export async function isSession(env: AppEnv, session: string | undefined) {
  return Boolean(session) && (await env.MEMOS_CACHE.get(`session:${session}`)) === "owner";
}

export const endSession = (env: AppEnv, session: string) =>
  env.MEMOS_CACHE.delete(`session:${session}`);

export async function loadProfile(env: AppEnv): Promise<Owner | null> {
  const parsed = ownerSchema.safeParse(await env.MEMOS_CACHE.get(PROFILE_KEY, "json"));
  return parsed.success ? parsed.data : null;
}

const keys = createRemoteJWKSet(new URL(`${ISSUER}/jwks`));

export async function isOwner(env: AppEnv, token: string) {
  const verified = await jwtVerify(token, keys, { issuer: ISSUER, audience: RESOURCE }).catch(
    () => null,
  );
  return verified !== null && verified.payload.sub === env.OWNER_ID;
}
