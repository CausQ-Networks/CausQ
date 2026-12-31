import { b64urlToBytes, decodeJwtPart, json } from "./util.js";

const jwksCache = {};

function stripSlash(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function teamDomain(env) {
  const raw = String(env.TEAM_DOMAIN || "").trim();
  if (!raw) return "";
  return raw.startsWith("http") ? stripSlash(raw) : `https://${stripSlash(raw)}`;
}

function allowedIssuers(env, team) {
  const extra = String(env.ACCESS_EXTRA_ISSUERS || "")
    .split(",")
    .map((item) => stripSlash(item))
    .filter(Boolean);
  return [stripSlash(team), ...extra];
}

function isLocalRequest(request) {
  const host = new URL(request.url).hostname;
  if (host === "localhost" || host === "127.0.0.1") return true;
  // wrangler dev still reports the production route hostname, and local
  // requests do not carry CF-Ray. Production traffic always does.
  if (!request.headers.get("CF-Ray") && !request.headers.get("cf-ray")) return true;
  return false;
}

export function accessBypassed(request, env) {
  const flag = String(env.ACCESS_DEV_BYPASS || "").trim().toLowerCase();
  if ((flag === "1" || flag === "true" || flag === "yes") && isLocalRequest(request)) return true;
  return false;
}

export async function requireAccess(request, env) {
  if (accessBypassed(request, env)) {
    return { email: "dev@localhost", bypass: true };
  }

  const aud = String(env.ACCESS_AUD || "").trim();
  const team = teamDomain(env);
  const required = String(env.ACCESS_REQUIRED || "true") !== "false";

  if (!aud || !team) {
    if (!required && isLocalRequest(request)) {
      return { email: "dev@localhost", bypass: true };
    }
    return { error: json({ ok: false, error: "Cloudflare Access is not configured" }, 401) };
  }

  const token =
    request.headers.get("Cf-Access-Jwt-Assertion") ||
    request.headers.get("cf-access-jwt-assertion") ||
    "";
  if (!token) {
    return { error: json({ ok: false, error: "missing Access token" }, 401) };
  }

  try {
    const payload = await verifyAccessJwt(token, team, aud, env);
    return { email: payload.email || payload.sub || "access-user", payload };
  } catch (err) {
    return {
      error: json(
        { ok: false, error: "invalid Access token", reason: err && err.message ? err.message : String(err) },
        401
      ),
    };
  }
}

async function verifyAccessJwt(token, team, aud, env) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("malformed jwt");
  const header = decodeJwtPart(parts[0]);
  const payload = decodeJwtPart(parts[1]);
  if (header.alg !== "RS256") throw new Error("unexpected alg");

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && now > payload.exp + 60) throw new Error("expired");
  if (payload.nbf && now + 60 < payload.nbf) throw new Error("nbf");

  const iss = stripSlash(payload.iss);
  const issuers = allowedIssuers(env, team);
  if (!issuers.includes(iss)) throw new Error("issuer " + payload.iss);

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(aud)) throw new Error("audience");

  const jwk = await findJwk(iss, header.kid);
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!ok) throw new Error("signature");
  return payload;
}

async function findJwk(issuer, kid) {
  const now = Date.now();
  let cached = jwksCache[issuer];
  const stale =
    !cached ||
    now - cached.fetchedAt > 60 * 60 * 1000 ||
    !(cached.keys || []).some((k) => k.kid === kid);
  if (stale) {
    const res = await fetch(`${issuer}/cdn-cgi/access/certs`);
    if (!res.ok) throw new Error("jwks fetch failed");
    const data = await res.json();
    cached = jwksCache[issuer] = { keys: data.keys || [], fetchedAt: now };
  }
  const jwk = (cached.keys || []).find((k) => k.kid === kid);
  if (!jwk) throw new Error("no jwk for kid");
  return jwk;
}
