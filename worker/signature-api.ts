// This handler is private to the portal. The caller must verify the owner's
// Cloudflare Access assertion before handing over a request or the D1 binding.
const ORIGIN = "https://www.memphismaterialhandling.com";
const BODY_LIMIT = 8192;
const NEW_ID = /^p-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const LIMITS = {
  name: 56, title: 70, company: 65, direct: 24, office: 24,
  email: 90, web: 100, design: 7, reply: 5,
};
type Profile = Record<keyof typeof LIMITS, string>;
type DraftRow = { id: string; version: number; updated_at: string; profile: string; original: string };
const COLUMNS = "id, version, updated_at, profile, original";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: {
    "Cache-Control": "private, no-store, max-age=0",
    "CDN-Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
    ...(status === 405 ? { Allow: "GET, PUT, DELETE" } : {}),
  } });
}

function error(status: number, code: string, message: string) {
  return json({ error: message, code }, status);
}
const invalid = () => error(400, "invalid", "Check the draft details and try again.");
const conflict = () => error(409, "conflict", "This draft changed or was deleted. Reload the drafts before trying again.");
const unavailable = () => error(503, "unavailable", "Signature storage is temporarily unavailable.");
const tooLarge = () => error(413, "too_large", "The draft exceeds the size limit.");

function hasFields(value: unknown, fields: string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

function isPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return /^\+?[\d .()–-]+$/.test(value) && (value.startsWith("+")
    ? digits.length >= 7 && digits.length <= 15
    : digits.length === 10 || (digits.length === 11 && digits.startsWith("1")));
}

function isDomain(host: string) {
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host);
}

function parseProfile(value: unknown): Profile | null {
  if (!hasFields(value, Object.keys(LIMITS))) return null;
  for (const [key, max] of Object.entries(LIMITS)) {
    const field = value[key];
    if (typeof field !== "string" || field.length > max || (!field && key !== "office") ||
        field !== field.trim() || /[<>\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(field)) return null;
  }
  const profile = value as Profile;
  if (!["river", "classic", "letter"].includes(profile.design) || !["short", "full"].includes(profile.reply)) return null;
  if (!isPhone(profile.direct) || (profile.office && !isPhone(profile.office))) return null;
  const [local, domain, extra] = profile.email.split("@");
  if (!domain || extra !== undefined || !isDomain(domain) || local.length > 64 ||
      !/^[a-z0-9.!$%'+_~-]+$/i.test(local) || /^\.|\.\.|\.$/.test(local)) return null;

  // Persist only HTTPS links, with no credentials or nonstandard ports.
  if (/[\s\\"]/.test(profile.web)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(profile.web) ? profile.web : "https://" + profile.web);
    if (!isDomain(url.hostname) || url.username || url.password || url.port) return null;
    url.protocol = "https:";
    if (url.href.length > LIMITS.web) return null;
    return { ...profile, web: url.href };
  } catch {
    return null;
  }
}

function draft(row: DraftRow) {
  const profile = parseProfile(JSON.parse(row.profile));
  const original = parseProfile(JSON.parse(row.original));
  if (!profile || !original) throw new Error("Invalid stored signature");
  return { id: row.id, version: row.version, updatedAt: row.updated_at, profile, original };
}

async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get("Content-Length")) > BODY_LIMIT) return tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return invalid();
  const bytes = new Uint8Array(BODY_LIMIT);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > BODY_LIMIT - offset) {
        await reader.cancel().catch(() => {});
        return tooLarge();
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)));
  } catch {
    return invalid();
  } finally {
    reader.releaseLock();
  }
}

export async function handleSignatureApi(request: Request, db?: D1Database): Promise<Response> {
  const { method, headers } = request;
  if (!["GET", "PUT", "DELETE"].includes(method)) return error(405, "method", "Method not allowed.");
  if (new URL(request.url).origin !== ORIGIN) return error(403, "forbidden", "Access denied.");
  if (method !== "GET") {
    if (headers.get("Origin") !== ORIGIN || headers.get("X-MMH-Action") !== "signatures" ||
        (headers.has("Sec-Fetch-Site") && headers.get("Sec-Fetch-Site") !== "same-origin")) {
      return error(403, "forbidden", "Access denied.");
    }
    if (!/^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?$/i.test(headers.get("Content-Type") || "")) {
      return error(415, "format", "Send the draft as JSON.");
    }
  }
  if (!db) return unavailable();

  try {
    if (method === "GET") {
      const rows = await db.prepare(
        "SELECT " + COLUMNS + " FROM mmh_signature_drafts ORDER BY (id = 'primary') DESC, email"
      ).all<DraftRow>();
      return json({ drafts: rows.results.map(draft) });
    }

    const body = await readBody(request);
    if (body instanceof Response) return body;
    if (!hasFields(body, method === "PUT" ? ["id", "version", "profile"] : ["id", "version"])) return invalid();
    const { id, version } = body;
    if (typeof id !== "string" || (id !== "primary" && !NEW_ID.test(id)) ||
        typeof version !== "number" || !Number.isSafeInteger(version) || version < 0 ||
        version === Number.MAX_SAFE_INTEGER) return invalid();

    if (method === "DELETE") {
      if (id === "primary") return error(403, "protected", "The original draft cannot be deleted.");
      if (!version) return invalid();
      const removed = await db.prepare(
        "DELETE FROM mmh_signature_drafts WHERE id = ? AND version = ? RETURNING id"
      ).bind(id, version).first();
      return removed ? json({ deleted: true }) : conflict();
    }

    const profile = parseProfile(body.profile);
    if (!profile || (version === 0 && id === "primary")) return invalid();
    const serialized = JSON.stringify(profile);
    const stamp = new Date().toISOString();
    // Only creation sets the original. Each edit checks and increments the
    // version in the same statement that returns the saved row.
    const statement = version === 0
      ? db.prepare(
        "INSERT INTO mmh_signature_drafts (id, email, profile, original, version, updated_at) " +
        "VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT(id) DO NOTHING RETURNING " + COLUMNS
      ).bind(id, profile.email, serialized, serialized, stamp)
      : db.prepare(
        "UPDATE mmh_signature_drafts SET email = ?, profile = ?, version = version + 1, updated_at = ? " +
        "WHERE id = ? AND version = ? RETURNING " + COLUMNS
      ).bind(profile.email, serialized, stamp, id, version);
    const row = await statement.first<DraftRow>();
    return row ? json({ draft: draft(row) }) : conflict();
  } catch (cause) {
    // Never return or log a raw database error, statement, or user input.
    if (cause instanceof Error && /UNIQUE constraint failed: mmh_signature_drafts\.email\b/i.test(cause.message)) {
      return error(409, "duplicate", "A draft already uses that email address.");
    }
    return unavailable();
  }
}
