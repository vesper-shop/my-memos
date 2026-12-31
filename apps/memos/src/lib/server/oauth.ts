import { env } from "cloudflare:workers";
import { ISSUER, isOwner, RESOURCE, type Owner } from "#lib/server/account.ts";

export const PROTECTED_RESOURCE_METADATA = {
  resource: RESOURCE,
  authorization_servers: [ISSUER],
  scopes_supported: ["openid", "profile"],
  bearer_methods_supported: ["header"],
  resource_name: "my memos",
};

export async function isOwnerRequest(request: Request, user: Owner | null): Promise<boolean> {
  const header = request.headers.get("authorization");
  if (!header) return user !== null;
  const token = header.match(/^Bearer (.+)$/);
  return token !== null && isOwner(env, token[1]);
}
