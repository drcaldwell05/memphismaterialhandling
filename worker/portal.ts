import { createRemoteJWKSet, jwtVerify } from "jose";
import { portalStyles, renderPortal } from "./portal-ui";
import { handleSignatureApi } from "./signature-api";
import { signaturePage } from "./signatures/page";

// Pin the Access application, team and only permitted user on the server.
// Never infer these from the incoming URL, unverified claims or client headers.
const origin = "https://www.memphismaterialhandling.com";
let cachedKeys: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

function readConfig(value: string) {
  const { issuer, audience, owner } = JSON.parse(value);
  if (typeof issuer !== "string" || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
      typeof audience !== "string" || !/^[a-f0-9]{64}$/.test(audience) ||
      typeof owner !== "string" || !/^[^@\s]+@[^@\s]+$/.test(owner)) throw new Error("Invalid portal configuration");
  if (!cachedKeys || cachedKeys.issuer !== issuer) {
    cachedKeys = { issuer, keys: createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer), {
      timeoutDuration: 5000, cacheMaxAge: 300000,
    }) };
  }
  return { issuer, audience, owner, keys: cachedKeys.keys };
}

const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "CDN-Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function deny(status: number) {
  return new Response(null, { status, headers: {
    ...privateHeaders,
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    ...(status === 405 ? { Allow: "GET, HEAD" } : {}),
  } });
}

export async function handlePortal(request: Request, settings?: string, db?: D1Database): Promise<Response> {
  const url = new URL(request.url);
  const signaturesApi = [
    "/dashboard/api/signatures",
    "/dashboard/api/signatures/history",
    "/dashboard/api/signatures/prepare",
    "/dashboard/api/signatures/preview",
  ].includes(url.pathname);
  if (url.origin !== origin || (!signaturesApi && url.pathname !== "/dashboard" && url.pathname !== "/dashboard/")) return deny(404);
  if (!signaturesApi && request.method !== "GET" && request.method !== "HEAD") return deny(405);
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || token.length > 16384 || !settings) return deny(403);
  let email: string;

  try {
    const { issuer, audience, owner, keys } = readConfig(settings);
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256"], issuer, audience, maxTokenAge: "1h",
      requiredClaims: ["sub", "email", "exp", "iat", "type"],
    });
    if (payload.type !== "app" || typeof payload.sub !== "string" || !payload.sub.trim() ||
        typeof payload.email !== "string") return deny(403);

    email = payload.email.toLowerCase();
    if (email !== owner.toLowerCase()) return deny(403);
  } catch {
    // Expired sessions, invalid assertions and key service failures all fail closed.
    return deny(403);
  }

  if (signaturesApi) return handleSignatureApi(request, db);
  const section = url.searchParams.get("section") || "";
  if (section === "signatures") return signaturePage(email, request.method === "HEAD", privateHeaders);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(portalStyles));
  const styleHash = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const html = request.method === "HEAD" ? null :
    renderPortal(email, "/cdn-cgi/access/logout", section);
  return new Response(html, { headers: {
    ...privateHeaders,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; img-src 'self'; font-src 'self'; style-src 'sha256-" + styleHash + "'",
  } });
}
