var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/util.js
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
__name(nowIso, "nowIso");
function uid(prefix) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}
__name(uid, "uid");
function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(extra.origin),
      ...extra.headers
    }
  });
}
__name(json, "json");
function corsHeaders(origin) {
  const allow = origin && isAllowedOrigin(origin) ? origin : "https://causq.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Cf-Access-Jwt-Assertion, Authorization",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin"
  };
}
__name(corsHeaders, "corsHeaders");
function isAllowedOrigin(origin) {
  try {
    const u = new URL(origin);
    if (u.hostname === "causq.com" || u.hostname === "www.causq.com") return true;
    if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return true;
    return false;
  } catch {
    return false;
  }
}
__name(isAllowedOrigin, "isAllowedOrigin");
function parseJsonSafe(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}
__name(parseJsonSafe, "parseJsonSafe");
function asList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (value == null || value === "") return [];
  if (typeof value === "string") {
    const parsed = parseJsonSafe(value, null);
    if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
    return value.split(/[,;\n]/).map((v) => v.trim()).filter(Boolean);
  }
  return [];
}
__name(asList, "asList");
function encodeList(value) {
  return JSON.stringify(asList(value));
}
__name(encodeList, "encodeList");
function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}
__name(validEmail, "validEmail");
function clean(value) {
  const s = value == null ? "" : String(value).trim();
  return s.length ? s : "";
}
__name(clean, "clean");
function firstName(name) {
  const s = clean(name);
  return s ? s.split(/\s+/)[0] : "there";
}
__name(firstName, "firstName");
function dayKey(date = /* @__PURE__ */ new Date()) {
  return date.toISOString().slice(0, 10);
}
__name(dayKey, "dayKey");
function startOfWeekMonday(date = /* @__PURE__ */ new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
__name(startOfWeekMonday, "startOfWeekMonday");
function htmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
__name(htmlEscape, "htmlEscape");
async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(hmacHex, "hmacHex");
function timingSafeEqual(a, b) {
  const aa = String(a || "");
  const bb = String(b || "");
  if (aa.length !== bb.length) return false;
  let out = 0;
  for (let i = 0; i < aa.length; i++) out |= aa.charCodeAt(i) ^ bb.charCodeAt(i);
  return out === 0;
}
__name(timingSafeEqual, "timingSafeEqual");
function b64urlToBytes(input) {
  const pad = "=".repeat((4 - input.length % 4) % 4);
  const b64 = (input + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
__name(b64urlToBytes, "b64urlToBytes");
function decodeJwtPart(part) {
  const bytes = b64urlToBytes(part);
  return JSON.parse(new TextDecoder().decode(bytes));
}
__name(decodeJwtPart, "decodeJwtPart");

// src/auth.js
var jwksCache = {};
function stripSlash(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}
__name(stripSlash, "stripSlash");
function teamDomain(env) {
  const raw = String(env.TEAM_DOMAIN || "").trim();
  if (!raw) return "";
  return raw.startsWith("http") ? stripSlash(raw) : `https://${stripSlash(raw)}`;
}
__name(teamDomain, "teamDomain");
function allowedIssuers(env, team) {
  const extra = String(env.ACCESS_EXTRA_ISSUERS || "").split(",").map((item) => stripSlash(item)).filter(Boolean);
  return [stripSlash(team), ...extra];
}
__name(allowedIssuers, "allowedIssuers");
function isLocalRequest(request) {
  const host = new URL(request.url).hostname;
  if (host === "localhost" || host === "127.0.0.1") return true;
  if (!request.headers.get("CF-Ray") && !request.headers.get("cf-ray")) return true;
  return false;
}
__name(isLocalRequest, "isLocalRequest");
function accessBypassed(request, env) {
  const flag = String(env.ACCESS_DEV_BYPASS || "").trim().toLowerCase();
  if ((flag === "1" || flag === "true" || flag === "yes") && isLocalRequest(request)) return true;
  return false;
}
__name(accessBypassed, "accessBypassed");
async function requireAccess(request, env) {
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
  const token = request.headers.get("Cf-Access-Jwt-Assertion") || request.headers.get("cf-access-jwt-assertion") || "";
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
      )
    };
  }
}
__name(requireAccess, "requireAccess");
async function verifyAccessJwt(token, team, aud, env) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("malformed jwt");
  const header = decodeJwtPart(parts[0]);
  const payload = decodeJwtPart(parts[1]);
  if (header.alg !== "RS256") throw new Error("unexpected alg");
  const now = Math.floor(Date.now() / 1e3);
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
__name(verifyAccessJwt, "verifyAccessJwt");
async function findJwk(issuer, kid) {
  const now = Date.now();
  let cached = jwksCache[issuer];
  const stale = !cached || now - cached.fetchedAt > 60 * 60 * 1e3 || !(cached.keys || []).some((k) => k.kid === kid);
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
__name(findJwk, "findJwk");

// src/llm.js
function llmConfigured(env) {
  return Boolean(env.LLM_API_KEY);
}
__name(llmConfigured, "llmConfigured");
function classifyLlmError(message, status) {
  const text = String(message || "");
  const code = Number(status || 0);
  if (/insufficient_quota|exceeded your current quota|billing_hard_limit|credit/i.test(text)) {
    return {
      state: "quota",
      message: "AI credits exhausted. Add OpenAI credits."
    };
  }
  if (code === 429 || /\b429\b/.test(text) || /rate limit/i.test(text)) {
    return {
      state: "rate_limit",
      message: "The AI provider is rate limiting requests. Retry shortly."
    };
  }
  return {
    state: "error",
    message: text.slice(0, 240) || "LLM request failed"
  };
}
__name(classifyLlmError, "classifyLlmError");
async function completeJson(env, { system, user, fallback }) {
  if (!llmConfigured(env)) {
    await recordLlmOutcome(env, { state: "missing", message: "No LLM key. Sample scoring is on." });
    return { data: fallback, mocked: true };
  }
  try {
    const text = await completeText(env, { system, user, json: true });
    const data = extractJson(text);
    if (!data) {
      await recordLlmOutcome(env, { state: "error", message: "llm json parse failed" });
      return { data: fallback, mocked: true, error: "llm json parse failed" };
    }
    await recordLlmOutcome(env, { state: "ok", message: "LLM responding" });
    return { data, mocked: false };
  } catch (err) {
    const classified = classifyLlmError(err && err.message ? err.message : err, err && err.status);
    console.error("llm error", err && err.message ? err.message : err);
    await recordLlmOutcome(env, classified);
    return { data: fallback, mocked: true, error: classified.message, llm_state: classified.state };
  }
}
__name(completeJson, "completeJson");
async function completeText(env, { system, user, json: json2 = false }) {
  const provider = String(env.LLM_PROVIDER || "openai").toLowerCase();
  if (provider === "anthropic") return anthropicComplete(env, { system, user, json: json2 });
  return openaiComplete(env, { system, user, json: json2 });
}
__name(completeText, "completeText");
async function readLlmStatus(env, workspaceId) {
  if (!llmConfigured(env)) {
    return { state: "missing", message: "No LLM key. Sample scoring is on.", configured: false };
  }
  if (!env.DB || !workspaceId) {
    return { state: "ready", message: "LLM key is set.", configured: true };
  }
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE workspace_id = ? AND key = 'llm_status'").bind(workspaceId).first();
    const parsed = parseJsonSafe(row && row.value, null);
    if (parsed && parsed.state) return { ...parsed, configured: true };
  } catch (err) {
    console.error("llm status read failed", err && err.message ? err.message : err);
  }
  return { state: "ready", message: "LLM key is set.", configured: true };
}
__name(readLlmStatus, "readLlmStatus");
async function recordLlmOutcome(env, outcome) {
  if (!env.DB) return;
  const workspaceId = env.DEFAULT_WORKSPACE_ID || "ws_causq";
  try {
    await env.DB.prepare("INSERT OR REPLACE INTO settings (workspace_id, key, value) VALUES (?, 'llm_status', ?)").bind(workspaceId, JSON.stringify({ ...outcome, at: (/* @__PURE__ */ new Date()).toISOString() })).run();
  } catch (err) {
    console.error("llm status persist failed", err && err.message ? err.message : err);
  }
}
__name(recordLlmOutcome, "recordLlmOutcome");
async function openaiComplete(env, { system, user, json: json2 }) {
  const base = String(env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = env.LLM_MODEL || "gpt-4o-mini";
  const body = {
    model,
    temperature: 0.3,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user }
    ]
  };
  if (json2) body.response_format = { type: "json_object" };
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.LLM_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const t = await res.text();
    const err = new Error(`LLM ${res.status}: ${t.slice(0, 400)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}
__name(openaiComplete, "openaiComplete");
async function anthropicComplete(env, { system, user, json: json2 }) {
  const base = String(env.LLM_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "");
  const model = env.LLM_MODEL || "claude-3-5-haiku-latest";
  const res = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": env.LLM_API_KEY,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      temperature: 0.3,
      system: json2 ? `${system}
Return only valid JSON.` : system,
      messages: [{ role: "user", content: user }]
    })
  });
  if (!res.ok) {
    const t = await res.text();
    const err = new Error(`LLM ${res.status}: ${t.slice(0, 400)}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return data.content?.[0]?.text || "";
}
__name(anthropicComplete, "anthropicComplete");
function extractJson(text) {
  const raw = String(text || "").trim();
  const direct = parseJsonSafe(raw, null);
  if (direct) return direct;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) return parseJsonSafe(raw.slice(start, end + 1), null);
  return null;
}
__name(extractJson, "extractJson");

// src/smtp.js
var encoder = new TextEncoder();
var decoder = new TextDecoder();
function smtpConfig(env) {
  const port = Number(env.SMTP_PORT || 465);
  const secure = String(env.SMTP_SECURE || (port === 465 ? "on" : "off")).toLowerCase();
  return {
    host: env.SMTP_HOST || "smtp.zoho.in",
    port,
    user: env.SMTP_USER || env.FROM_EMAIL || "hello@causq.com",
    password: env.SMTP_PASSWORD || "",
    secureTransport: secure === "off" || secure === "false" ? "off" : "on"
  };
}
__name(smtpConfig, "smtpConfig");
function buildRfc5322({
  fromEmail,
  fromName,
  toEmail,
  toName,
  subject,
  text,
  html,
  unsubscribeUrl,
  replyTo,
  messageId,
  date = /* @__PURE__ */ new Date()
}) {
  const boundary = `causq_${crypto.randomUUID().replace(/-/g, "")}`;
  const id = messageId || `<${crypto.randomUUID()}@causq.com>`;
  const reply = replyTo || fromEmail;
  const unsubMailto = `mailto:${fromEmail}?subject=unsubscribe`;
  const headers = [
    `From: ${formatAddress(fromName, fromEmail)}`,
    `To: ${formatAddress(toName, toEmail)}`,
    `Subject: ${encodeHeader(subject || "")}`,
    `Date: ${rfc2822Date(date)}`,
    `Message-ID: ${id}`,
    `Reply-To: ${reply}`,
    "MIME-Version: 1.0"
  ];
  if (unsubscribeUrl) {
    headers.push(`List-Unsubscribe: <${unsubscribeUrl}>, <${unsubMailto}>`);
    headers.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  }
  let body;
  if (html) {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    body = [
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      normalizeBody(text || ""),
      `--${boundary}`,
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      normalizeBody(html),
      `--${boundary}--`,
      ""
    ].join("\r\n");
  } else {
    headers.push("Content-Type: text/plain; charset=utf-8");
    headers.push("Content-Transfer-Encoding: 8bit");
    body = `${normalizeBody(text || "")}\r
`;
  }
  return {
    messageId: id,
    raw: `${headers.join("\r\n")}\r
\r
${body}`
  };
}
__name(buildRfc5322, "buildRfc5322");
function dotStuff(raw) {
  return String(raw).replace(/\r?\n/g, "\r\n").split("\r\n").map((line) => line.startsWith(".") ? `.${line}` : line).join("\r\n");
}
__name(dotStuff, "dotStuff");
async function sendSmtpMail(env, message, connectFn) {
  const cfg = smtpConfig(env);
  if (!cfg.password) {
    return { ok: true, mocked: true, provider: "zoho_smtp", detail: "SMTP_PASSWORD missing, send mocked" };
  }
  const connect = connectFn || await defaultConnect();
  const socket = connect(
    { hostname: cfg.host, port: cfg.port },
    { secureTransport: cfg.secureTransport }
  );
  await socket.opened;
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const inbox = createLineReader(reader);
  try {
    await expect(inbox, 220, "SMTP greeting");
    await command(writer, inbox, `EHLO causq.com`, 250, "EHLO");
    await command(writer, inbox, "AUTH LOGIN", 334, "AUTH LOGIN");
    await command(writer, inbox, btoa(cfg.user), 334, "SMTP username");
    const auth = await command(writer, inbox, btoa(cfg.password), 235, "SMTP password", true);
    if (auth.code !== 235) {
      throw smtpError(auth, "auth");
    }
    await command(writer, inbox, `MAIL FROM:<${message.fromEmail}>`, 250, "MAIL FROM");
    await command(writer, inbox, `RCPT TO:<${message.toEmail}>`, [250, 251], "RCPT TO");
    await command(writer, inbox, "DATA", 354, "DATA");
    const stuffed = dotStuff(message.raw);
    await writer.write(encoder.encode(`${stuffed}\r
.\r
`));
    const dataReply = await inbox.readReply();
    if (dataReply.code !== 250) throw smtpError(dataReply, "data");
    await writer.write(encoder.encode("QUIT\r\n"));
    return {
      ok: true,
      mocked: false,
      provider: "zoho_smtp",
      detail: dataReply.text,
      messageId: message.messageId
    };
  } finally {
    try {
      writer.releaseLock();
    } catch {
    }
    try {
      reader.releaseLock();
    } catch {
    }
    try {
      await socket.close();
    } catch {
    }
  }
}
__name(sendSmtpMail, "sendSmtpMail");
async function defaultConnect() {
  const mod = await import("cloudflare:sockets");
  return mod.connect;
}
__name(defaultConnect, "defaultConnect");
function createLineReader(reader) {
  let buffer = "";
  return {
    async readReply() {
      const lines = [];
      while (true) {
        const line = await this.readLine();
        lines.push(line);
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) break;
        if (!/^\d{3}-/.test(line) && lines.length > 20) break;
      }
      const last = lines[lines.length - 1] || "";
      return { code: Number(last.slice(0, 3) || 0), text: lines.join("\n"), lines };
    },
    async readLine() {
      while (!buffer.includes("\n")) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      const idx = buffer.indexOf("\n");
      if (idx === -1) {
        const line2 = buffer;
        buffer = "";
        return line2.replace(/\r$/, "");
      }
      const line = buffer.slice(0, idx).replace(/\r$/, "");
      buffer = buffer.slice(idx + 1);
      return line;
    }
  };
}
__name(createLineReader, "createLineReader");
async function command(writer, inbox, line, expected, label, allowFail = false) {
  await writer.write(encoder.encode(`${line}\r
`));
  const reply = await inbox.readReply();
  const codes = Array.isArray(expected) ? expected : [expected];
  if (!codes.includes(reply.code) && !allowFail) throw smtpError(reply, label);
  return reply;
}
__name(command, "command");
async function expect(inbox, code, label) {
  const reply = await inbox.readReply();
  if (reply.code !== code) throw smtpError(reply, label);
  return reply;
}
__name(expect, "expect");
function smtpError(reply, stage) {
  const text = String(reply?.text || "");
  const code = reply?.code || 0;
  let kind = "smtp_error";
  if (stage === "auth" || code === 535 || /auth/i.test(text)) kind = "auth_failed";
  else if (/smtp.*(not|disabled|access)|not allowed to send|plan|relay/i.test(text) || code === 550 || code === 553) {
    kind = "smtp_access_denied";
  } else if (stage === "SMTP greeting" || code === 421) kind = "smtp_unavailable";
  const err = new Error(`${kind}: ${stage} failed (${code}) ${text}`.trim());
  err.kind = kind;
  err.smtp = reply;
  return err;
}
__name(smtpError, "smtpError");
function formatAddress(name, email) {
  const cleanEmail = String(email || "").trim();
  const cleanName = String(name || "").replace(/"/g, "");
  return cleanName ? `"${cleanName}" <${cleanEmail}>` : cleanEmail;
}
__name(formatAddress, "formatAddress");
function encodeHeader(value) {
  const s = String(value || "");
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=`;
}
__name(encodeHeader, "encodeHeader");
function rfc2822Date(date) {
  return date.toUTCString().replace("GMT", "+0000");
}
__name(rfc2822Date, "rfc2822Date");
function normalizeBody(value) {
  return String(value || "").replace(/\r?\n/g, "\r\n");
}
__name(normalizeBody, "normalizeBody");
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
__name(sleep, "sleep");
function randomSpacingMs() {
  return 1500 + Math.floor(Math.random() * 2500);
}
__name(randomSpacingMs, "randomSpacingMs");

// src/mail.js
var MS_API = "https://api.mailersend.com/v1";
function emailProviderName(env) {
  return String(env.EMAIL_PROVIDER || "zoho_smtp").toLowerCase();
}
__name(emailProviderName, "emailProviderName");
function emailProviderStatus(env) {
  const provider = emailProviderName(env);
  if (provider === "mailersend") {
    return {
      provider,
      configured: Boolean(env.MAILERSEND_API_KEY),
      mocked: !env.MAILERSEND_API_KEY
    };
  }
  return {
    provider: "zoho_smtp",
    configured: Boolean(env.SMTP_PASSWORD),
    mocked: !env.SMTP_PASSWORD,
    host: env.SMTP_HOST || "smtp.zoho.in",
    port: Number(env.SMTP_PORT || 465),
    user: env.SMTP_USER || env.FROM_EMAIL || "hello@causq.com"
  };
}
__name(emailProviderStatus, "emailProviderStatus");
async function sendEmail(env, { to, subject, text, html, unsubscribeUrl }) {
  const status = emailProviderStatus(env);
  if (status.mocked) {
    console.warn(`${status.provider} not configured, mocked send '${subject}' to ${to.email}`);
    return {
      ok: true,
      mocked: true,
      provider: status.provider,
      detail: status.provider === "mailersend" ? "MAILERSEND_API_KEY missing, send mocked" : "SMTP_PASSWORD missing, send mocked"
    };
  }
  if (status.provider === "mailersend") return sendMailerSend(env, { to, subject, text, html, unsubscribeUrl });
  return sendZohoSmtp(env, { to, subject, text, html, unsubscribeUrl });
}
__name(sendEmail, "sendEmail");
async function sendZohoSmtp(env, { to, subject, text, html, unsubscribeUrl }) {
  const fromEmail = env.FROM_EMAIL || "hello@causq.com";
  const fromName = env.FROM_NAME || "CausQ";
  const built = buildRfc5322({
    fromEmail,
    fromName,
    toEmail: to.email,
    toName: to.name,
    subject,
    text,
    html: html || `<p>${htmlEscape(text || "").replace(/\n/g, "<br>")}</p>`,
    unsubscribeUrl,
    replyTo: fromEmail
  });
  try {
    return await sendSmtpMail(env, {
      fromEmail,
      toEmail: to.email,
      raw: built.raw,
      messageId: built.messageId
    });
  } catch (err) {
    const wrapped = new Error(err && err.message ? err.message : "SMTP send failed");
    wrapped.kind = err && err.kind ? err.kind : "smtp_error";
    throw wrapped;
  }
}
__name(sendZohoSmtp, "sendZohoSmtp");
async function sendMailerSend(env, { to, subject, text, html, unsubscribeUrl }) {
  const payload = {
    from: { email: env.FROM_EMAIL || "hello@causq.com", name: env.FROM_NAME || "CausQ" },
    to: [to],
    subject,
    text,
    html: html || `<p>${htmlEscape(text).replace(/\n/g, "<br>")}</p>`,
    headers: unsubscribeUrl ? [
      { name: "List-Unsubscribe", value: `<${unsubscribeUrl}>` },
      { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" }
    ] : void 0
  };
  const res = await fetch(`${MS_API}/email`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.MAILERSEND_API_KEY}`,
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest"
    },
    body: JSON.stringify(payload)
  });
  if (res.status !== 202 && !res.ok) {
    const t = await res.text();
    throw new Error(`MailerSend ${res.status}: ${t.slice(0, 300)}`);
  }
  return { ok: true, mocked: false, provider: "mailersend", detail: "mailersend" };
}
__name(sendMailerSend, "sendMailerSend");
function wrapOutreachHtml({ body, unsubscribeUrl, bookingUrl }) {
  const safe = htmlEscape(body).replace(/\n/g, "<br>");
  return `<div style="font-family:Instrument Sans,Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#1c2a3d;max-width:560px"><p>${safe}</p>` + (bookingUrl ? `<p><a href="${htmlEscape(bookingUrl)}" style="color:#0891b2">Book a 30-minute briefing</a></p>` : "") + `<p style="color:#6b7587;font-size:12px;margin-top:28px">CausQ \xB7 <a href="https://causq.com" style="color:#0891b2">causq.com</a>` + (unsubscribeUrl ? ` \xB7 <a href="${htmlEscape(unsubscribeUrl)}" style="color:#6b7587">Unsubscribe</a>` : "") + `</p></div>`;
}
__name(wrapOutreachHtml, "wrapOutreachHtml");

// src/pipeline.js
var SIGNAL_WEIGHT = {
  follows_us: 12,
  competitor_engagement: 16,
  hiring: 14,
  active_in_space: 10,
  job_change: 18
};
function heuristicScore(lead, icp, signals) {
  const roles = asList(icp?.roles).map((r) => r.toLowerCase());
  const industries = asList(icp?.industries).map((r) => r.toLowerCase());
  const regions = asList(icp?.regions).map((r) => r.toLowerCase());
  const title = String(lead.title || "").toLowerCase();
  const industry = String(lead.industry || lead.company_industry || "").toLowerCase();
  const location = String(lead.location || "").toLowerCase();
  let score = 28;
  const reasons = [];
  const roleHit = roles.find((r) => title.includes(r.toLowerCase()) || r.toLowerCase().includes(title));
  if (roleHit) {
    score += 28;
    reasons.push(`Title matches ICP role (${lead.title})`);
  } else if (/(chief|ciso|cio|cto|vp|head|director)/i.test(lead.title || "")) {
    score += 16;
    reasons.push("Senior technology buyer title");
  }
  if (industry && industries.some((i) => industry.includes(i) || i.includes(industry))) {
    score += 12;
    reasons.push(`Industry aligns with ICP (${lead.industry})`);
  }
  if (!regions.length || regions.includes("global") || regions.some((r) => location.includes(r))) {
    score += 6;
  }
  for (const signal of signals || []) {
    const w = SIGNAL_WEIGHT[signal.type] || 6;
    score += w;
    reasons.push(signalLabel(signal));
  }
  if (lead.email) score += 4;
  score = Math.max(1, Math.min(99, score));
  const reason = reasons.slice(0, 3).join(". ") || "Partial ICP fit, limited signals so far.";
  return { score, reason };
}
__name(heuristicScore, "heuristicScore");
async function scoreLead(env, lead, icp, signals) {
  const fallback = heuristicScore(lead, icp, signals);
  const result = await completeJson(env, {
    system: 'You score B2B prospects for CausQ. Return JSON {"score": number 1-99, "reason": "short sentence"}. Be strict. Prefer high-intent signals.',
    user: JSON.stringify({ icp, lead, signals }),
    fallback
  });
  const score = Math.max(1, Math.min(99, Number(result.data.score) || fallback.score));
  const reason = String(result.data.reason || fallback.reason).slice(0, 280);
  return { score, reason, mocked: result.mocked };
}
__name(scoreLead, "scoreLead");
async function draftMessages(env, { lead, icp, campaign, kind, bookingUrl }) {
  const fallback = templateDraft({ lead, icp, kind, bookingUrl });
  const result = await completeJson(env, {
    system: 'Write concise outbound for CausQ, an engineer-led consultancy. No em dashes. No hype. Return JSON {"email_subject":"...","email_body":"...","linkedin_body":"..."}. Keep email under 120 words. Include the booking URL in the email body.',
    user: JSON.stringify({
      kind,
      lead,
      icp,
      bookingUrl,
      campaign: campaign?.name
    }),
    fallback
  });
  return {
    email_subject: String(result.data.email_subject || fallback.email_subject).slice(0, 140),
    email_body: String(result.data.email_body || fallback.email_body),
    linkedin_body: String(result.data.linkedin_body || fallback.linkedin_body),
    mocked: result.mocked
  };
}
__name(draftMessages, "draftMessages");
function templateDraft({ lead, icp, kind, bookingUrl }) {
  const fn = firstName(lead.name);
  const sell = icp?.what_we_sell || "AI-native operations, network modernization, and quantum-era security";
  const pain = asList(icp?.pains)[0] || "keeping infrastructure ready for AI and the next decade of security";
  const booking = bookingUrl || "https://cal.com/causq/30min";
  if (kind === "followup") {
    return {
      email_subject: `Following up, ${fn}`,
      email_body: `Hi ${fn},

Circling back in case a short working session is useful. We help teams with ${sell}. If ${pain} is on your list this quarter, here is a time that works: ${booking}

If this is not relevant, reply and I will close the loop.

CausQ`,
      linkedin_body: `Hi ${fn}, following up on my earlier note. Happy to share how CausQ approaches ${pain}. Open to a short conversation?`
    };
  }
  return {
    email_subject: `${fn}, a practical note on ${pain.split(" ").slice(0, 6).join(" ")}`,
    email_body: `Hi ${fn},

I work with CausQ. We help technology and security leaders with ${sell}.

Noticed ${lead.company || "your team"} may be dealing with ${pain}. If a 30-minute briefing would help, you can pick a time here: ${booking}

If the timing is wrong, no need to reply.

CausQ`,
    linkedin_body: `Hi ${fn}, I lead conversations at CausQ on ${sell}. If ${pain} is current for ${lead.company || "your team"}, glad to compare notes.`
  };
}
__name(templateDraft, "templateDraft");
function signalLabel(signal) {
  const map = {
    follows_us: "Follows CausQ",
    competitor_engagement: "Engaged with a competitor",
    hiring: "Hiring signal",
    active_in_space: "Active in our space",
    job_change: "Recent job change"
  };
  const base = map[signal.type] || signal.type;
  return signal.detail ? `${base}: ${signal.detail}` : base;
}
__name(signalLabel, "signalLabel");

// src/providers.js
function listProviders(env) {
  return [
    { id: "csv", name: "CSV import", ready: true, kind: "source" },
    { id: "manual", name: "Manual add", ready: true, kind: "source" },
    {
      id: "apollo",
      name: "Apollo",
      ready: Boolean(env.APOLLO_API_KEY),
      kind: "enrichment",
      stub: !env.APOLLO_API_KEY
    },
    {
      id: "crustdata",
      name: "Crustdata",
      ready: Boolean(env.CRUSTDATA_API_KEY),
      kind: "enrichment",
      stub: !env.CRUSTDATA_API_KEY
    }
  ];
}
__name(listProviders, "listProviders");
function parseCsv(text) {
  const rows = splitCsv(String(text || "").replace(/^\uFEFF/, ""));
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return rows.slice(1).map((cols) => {
    const row = {};
    header.forEach((key, i) => {
      row[key] = cols[i] == null ? "" : String(cols[i]).trim();
    });
    return normalizeLeadInput(row);
  }).filter((lead) => lead.name);
}
__name(parseCsv, "parseCsv");
function normalizeLeadInput(row) {
  const name = clean(row.name || row.full_name || `${row.first_name || ""} ${row.last_name || ""}`);
  const email = clean(row.email || row.work_email).toLowerCase();
  const signals = [];
  const rawSignals = row.signals || row.signal || "";
  String(rawSignals).split(/[|,;]/).map((s) => s.trim().toLowerCase().replace(/\s+/g, "_")).filter(Boolean).forEach((type) => signals.push({ type, detail: row.signal_detail || "" }));
  if (row.follows_us) signals.push({ type: "follows_us", detail: "CSV flag" });
  if (row.hiring) signals.push({ type: "hiring", detail: clean(row.hiring) });
  return {
    name,
    email: validEmail(email) ? email : "",
    title: clean(row.title || row.role || row.job_title),
    company: clean(row.company || row.company_name || row.organization),
    domain: clean(row.domain || row.website || row.company_domain),
    industry: clean(row.industry),
    size: clean(row.company_size || row.size),
    location: clean(row.location || row.region || row.country),
    linkedin_url: clean(row.linkedin || row.linkedin_url),
    signals,
    source: row.source || "csv"
  };
}
__name(normalizeLeadInput, "normalizeLeadInput");
async function enrichLead(env, lead, providerId) {
  if (providerId === "apollo") return enrichApollo(env, lead);
  if (providerId === "crustdata") return enrichCrustdata(env, lead);
  return { ...lead, enrichment: { provider: providerId || "none", skipped: true } };
}
__name(enrichLead, "enrichLead");
async function enrichApollo(env, lead) {
  if (!env.APOLLO_API_KEY) {
    return {
      ...lead,
      enrichment: {
        provider: "apollo",
        stub: true,
        message: "APOLLO_API_KEY is not set. CSV and manual add still work."
      }
    };
  }
  const res = await fetch("https://api.apollo.io/api/v1/people/match", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": env.APOLLO_API_KEY
    },
    body: JSON.stringify({
      name: lead.name,
      organization_name: lead.company,
      domain: lead.domain,
      linkedin_url: lead.linkedin_url
    })
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Apollo ${res.status}: ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  const person = data.person || {};
  return {
    ...lead,
    email: lead.email || clean(person.email).toLowerCase(),
    title: lead.title || clean(person.title),
    linkedin_url: lead.linkedin_url || clean(person.linkedin_url),
    enrichment: { provider: "apollo", stub: false }
  };
}
__name(enrichApollo, "enrichApollo");
async function enrichCrustdata(env, lead) {
  if (!env.CRUSTDATA_API_KEY) {
    return {
      ...lead,
      enrichment: {
        provider: "crustdata",
        stub: true,
        message: "CRUSTDATA_API_KEY is not set. CSV and manual add still work."
      }
    };
  }
  const params = new URLSearchParams();
  if (lead.linkedin_url) params.set("linkedin_profile_url", lead.linkedin_url);
  else if (lead.email) params.set("business_email", lead.email);
  const res = await fetch(`https://api.crustdata.com/screener/person/enrich?${params}`, {
    headers: { Authorization: `Token ${env.CRUSTDATA_API_KEY}` }
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Crustdata ${res.status}: ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  const person = Array.isArray(data) ? data[0] : data;
  return {
    ...lead,
    email: lead.email || clean(person?.email || person?.business_email).toLowerCase(),
    title: lead.title || clean(person?.title || person?.headline),
    enrichment: { provider: "crustdata", stub: false }
  };
}
__name(enrichCrustdata, "enrichCrustdata");
function splitCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}
__name(splitCsv, "splitCsv");

// src/seed.js
var DEFAULT_WORKSPACE = "ws_causq";
async function ensureWorkspace(db, workspaceId, env) {
  const existing = await db.prepare("SELECT id FROM workspaces WHERE id = ?").bind(workspaceId).first();
  if (existing) return existing;
  const ts = nowIso();
  await db.prepare("INSERT INTO workspaces (id, name, website_url, created_at) VALUES (?, ?, ?, ?)").bind(workspaceId, "CausQ", "https://causq.com", ts).run();
  await db.prepare(
    "INSERT INTO campaigns (id, workspace_id, name, auto_send, daily_cap, booking_url, status, created_at) VALUES (?, ?, ?, 0, ?, ?, 'active', ?)"
  ).bind(
    "cmp_default",
    workspaceId,
    "CausQ outbound",
    Number(env.DAILY_SEND_CAP || 40),
    env.CAL_BOOKING_URL || "https://cal.com/causq/30min",
    ts
  ).run();
  return { id: workspaceId };
}
__name(ensureWorkspace, "ensureWorkspace");
async function wipeWorkspaceData(db, workspaceId) {
  const tables = ["signals", "messages", "replies", "meetings", "send_log", "suppressions", "leads", "companies", "icps"];
  for (const table of tables) {
    await db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?`).bind(workspaceId).run();
  }
}
__name(wipeWorkspaceData, "wipeWorkspaceData");
async function seedSampleData(db, workspaceId, env, { force = false } = {}) {
  await ensureWorkspace(db, workspaceId, env);
  const count = await db.prepare("SELECT COUNT(*) AS n FROM leads WHERE workspace_id = ?").bind(workspaceId).first();
  if (count && count.n > 0 && !force) return { seeded: false };
  if (force) await wipeWorkspaceData(db, workspaceId);
  const ts = nowIso();
  const icpId = "icp_sample";
  await db.prepare(
    `INSERT INTO icps (id, workspace_id, source_url, what_we_sell, industries, company_size, roles, regions, pains, buying_signals, value_props, raw_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    icpId,
    workspaceId,
    "https://causq.com",
    "Senior engineering for AI-native operations, network modernization, and quantum-era security, delivered as one integrated program.",
    JSON.stringify(["Financial services", "Telecom", "Critical infrastructure", "Technology"]),
    "500 to 20,000 employees",
    JSON.stringify(["CIO", "CISO", "CTO", "VP Infrastructure", "Head of Network Security"]),
    JSON.stringify(["Global"]),
    JSON.stringify([
      "AI programs stalled after the pilot",
      "Network not ready for AI and cloud traffic",
      "Harvest-now decrypt-later exposure"
    ]),
    JSON.stringify(["Hiring for platform or security roles", "Job change into a CIO or CISO seat", "Engaged with a peer consultancy"]),
    JSON.stringify(["Engineer-led, vendor-agnostic", "Built to hand over", "One system, not three programs"]),
    "{}",
    ts
  ).run();
  const leads = sampleLeads();
  for (const lead of leads) {
    const companyId = uid("co");
    await db.prepare(
      "INSERT INTO companies (id, workspace_id, name, domain, industry, size, location, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(companyId, workspaceId, lead.company, lead.domain, lead.industry, lead.size, lead.location, ts).run();
    await db.prepare(
      `INSERT INTO leads (id, workspace_id, company_id, campaign_id, name, email, title, linkedin_url, location, stage, score, score_reason, unsubscribed, unsubscribe_token, source, notes, created_at, updated_at)
         VALUES (?, ?, ?, 'cmp_default', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'sample', ?, ?, ?)`
    ).bind(
      lead.id,
      workspaceId,
      companyId,
      lead.name,
      lead.email,
      lead.title,
      lead.linkedin,
      lead.location,
      lead.stage,
      lead.score,
      lead.reason,
      uid("unsub"),
      lead.notes || "",
      ts,
      ts
    ).run();
    for (const signal of lead.signals) {
      await db.prepare("INSERT INTO signals (id, workspace_id, lead_id, type, detail, observed_at) VALUES (?, ?, ?, ?, ?, ?)").bind(uid("sig"), workspaceId, lead.id, signal.type, signal.detail, ts).run();
    }
    if (lead.draft) {
      await db.prepare(
        `INSERT INTO messages (id, workspace_id, lead_id, campaign_id, channel, kind, subject, body, status, created_at)
           VALUES (?, ?, ?, 'cmp_default', ?, ?, ?, ?, 'pending_review', ?)`
      ).bind(uid("msg"), workspaceId, lead.id, lead.draft.channel, lead.draft.kind, lead.draft.subject, lead.draft.body, ts).run();
    }
  }
  const week = mondayOfThisWeek();
  const meetings = [
    { lead_id: "ld_nina", name: "Nina S.", email: "nina.shah@northbridge.example", day: 0, hour: 9, min: 30 },
    { lead_id: "ld_omar", name: "Omar J.", email: "omar.j@helixbank.example", day: 0, hour: 15, min: 0 },
    { lead_id: "ld_sarah", name: "Sarah K.", email: "sarah.k@voltgrid.example", day: 1, hour: 10, min: 30 },
    { lead_id: "ld_hugo", name: "Hugo T.", email: "hugo.t@lumenrail.example", day: 2, hour: 14, min: 0 }
  ];
  for (const m of meetings) {
    const start = new Date(week);
    start.setUTCDate(week.getUTCDate() + m.day);
    start.setUTCHours(m.hour, m.min, 0, 0);
    const end = new Date(start.getTime() + 30 * 6e4);
    await db.prepare(
      `INSERT INTO meetings (id, workspace_id, lead_id, cal_uid, title, start_at, end_at, attendee_email, attendee_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(uid("mtg"), workspaceId, m.lead_id, uid("cal"), `Briefing with ${m.name}`, start.toISOString(), end.toISOString(), m.email, m.name, ts).run();
  }
  await db.prepare("INSERT INTO replies (id, workspace_id, lead_id, channel, body, received_at) VALUES (?, ?, ?, 'email', ?, ?)").bind(uid("rpl"), workspaceId, "ld_sarah", "Thanks, Thursday afternoon works if you still have a slot.", ts).run();
  return { seeded: true, leads: leads.length };
}
__name(seedSampleData, "seedSampleData");
function mondayOfThisWeek() {
  const d = /* @__PURE__ */ new Date();
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff));
  return monday;
}
__name(mondayOfThisWeek, "mondayOfThisWeek");
function sampleLeads() {
  return [
    {
      id: "ld_nina",
      name: "Nina Shah",
      email: "nina.shah@northbridge.example",
      title: "CISO",
      company: "Northbridge Bank",
      domain: "northbridge.example",
      industry: "Financial services",
      size: "8000",
      location: "Global",
      linkedin: "https://www.linkedin.com/in/example-nina",
      stage: "booked",
      score: 92,
      reason: "CISO title matches ICP. Hiring for crypto-agility. Follows CausQ.",
      signals: [
        { type: "hiring", detail: "Hiring a PQC program lead" },
        { type: "follows_us", detail: "Follows CausQ on LinkedIn" }
      ]
    },
    {
      id: "ld_omar",
      name: "Omar Javed",
      email: "omar.j@helixbank.example",
      title: "Head of Network Security",
      company: "Helix Bank",
      domain: "helixbank.example",
      industry: "Financial services",
      size: "4200",
      location: "Global",
      linkedin: "",
      stage: "booked",
      score: 88,
      reason: "Network security leader. Active SASE program.",
      signals: [{ type: "active_in_space", detail: "Posted about SASE rollout" }]
    },
    {
      id: "ld_sarah",
      name: "Sarah Klein",
      email: "sarah.k@voltgrid.example",
      title: "VP Infrastructure",
      company: "Voltgrid",
      domain: "voltgrid.example",
      industry: "Critical infrastructure",
      size: "2600",
      location: "Global",
      linkedin: "",
      stage: "booked",
      score: 86,
      reason: "VP Infrastructure. Job change in the last quarter. Briefing booked.",
      signals: [{ type: "job_change", detail: "Joined as VP Infrastructure" }]
    },
    {
      id: "ld_hugo",
      name: "Hugo Tanaka",
      email: "hugo.t@lumenrail.example",
      title: "CTO",
      company: "Lumenrail",
      domain: "lumenrail.example",
      industry: "Critical infrastructure",
      size: "5100",
      location: "Global",
      linkedin: "",
      stage: "booked",
      score: 90,
      reason: "CTO at a rail operator modernizing operational networks.",
      signals: [{ type: "hiring", detail: "Hiring network automation engineers" }]
    },
    {
      id: "ld_maya",
      name: "Maya N.",
      email: "maya.n@keelcloud.example",
      title: "CIO",
      company: "Keel Cloud",
      domain: "keelcloud.example",
      industry: "Technology",
      size: "1900",
      location: "Global",
      linkedin: "",
      stage: "qualified",
      score: 84,
      reason: "CIO at a cloud platform company. Competitor engagement.",
      signals: [{ type: "competitor_engagement", detail: "Commented on a peer consultancy post" }],
      draft: {
        channel: "email",
        kind: "first",
        subject: "Maya, a practical note on AI programs stalled after the pilot",
        body: "Hi Maya,\n\nI work with CausQ. We help technology leaders take AI programs out of the pilot and onto a network that can carry them.\n\nIf a 30-minute briefing would help, you can pick a time here: https://cal.com/causq/30min\n\nCausQ"
      }
    },
    {
      id: "ld_leo",
      name: "Leo Alvarez",
      email: "leo.a@meridianpay.example",
      title: "CISO",
      company: "Meridian Pay",
      domain: "meridianpay.example",
      industry: "Financial services",
      size: "3300",
      location: "Global",
      linkedin: "https://www.linkedin.com/in/example-leo",
      stage: "qualified",
      score: 81,
      reason: "CISO. Follows CausQ. Quantum exposure in payments.",
      signals: [{ type: "follows_us", detail: "Follows CausQ" }],
      draft: {
        channel: "linkedin",
        kind: "first",
        subject: "",
        body: "Hi Leo, I work with CausQ on quantum-era security for payments networks. If crypto-agility is on the 2026 list, glad to compare notes."
      }
    },
    {
      id: "ld_claire",
      name: "Claire Dubois",
      email: "claire.d@aetherisp.example",
      title: "Head of Network",
      company: "Aether ISP",
      domain: "aetherisp.example",
      industry: "Telecom",
      size: "6700",
      location: "Global",
      linkedin: "",
      stage: "contacted",
      score: 79,
      reason: "Head of Network at a telecom operator.",
      signals: [{ type: "active_in_space", detail: "Speaking on network automation" }]
    },
    {
      id: "ld_jonas",
      name: "Jonas P.",
      email: "jonas.p@fieldstone.example",
      title: "Director of Security Architecture",
      company: "Fieldstone",
      domain: "fieldstone.example",
      industry: "Technology",
      size: "1400",
      location: "Global",
      linkedin: "",
      stage: "signal",
      score: 73,
      reason: "Security architecture lead. Hiring signal.",
      signals: [{ type: "hiring", detail: "Hiring zero trust engineers" }]
    },
    {
      id: "ld_aisha",
      name: "Aisha Rahman",
      email: "aisha.r@solstice.example",
      title: "CTO",
      company: "Solstice Health",
      domain: "solstice.example",
      industry: "Technology",
      size: "2200",
      location: "Global",
      linkedin: "",
      stage: "signal",
      score: 70,
      reason: "CTO. Early signal only.",
      signals: [{ type: "active_in_space", detail: "Active in health-tech infrastructure" }]
    },
    {
      id: "ld_tom",
      name: "Tom Becker",
      email: "tom.b@northline.example",
      title: "VP Engineering",
      company: "Northline",
      domain: "northline.example",
      industry: "Telecom",
      size: "980",
      location: "Global",
      linkedin: "",
      stage: "contacted",
      score: 68,
      reason: "VP Engineering. Moderate ICP fit.",
      signals: [{ type: "follows_us", detail: "Follows CausQ" }]
    },
    extraLead("ld_priya", "Priya Shah", "priya.n@nimbus.example", "CISO", "Nimbus Pay", "Financial services", "qualified", 85, "competitor_engagement", "Engaged with a peer vendor"),
    extraLead("ld_owen", "Owen Blake", "owen.b@ridgeway.example", "Head of Infrastructure", "Ridgeway", "Technology", "contacted", 77, "hiring", "Hiring platform engineers"),
    extraLead("ld_hana", "Hana Ito", "hana.i@kestrel.example", "CTO", "Kestrel Grid", "Critical infrastructure", "qualified", 83, "job_change", "New CTO this quarter"),
    extraLead("ld_marc", "Marc Ellis", "marc.e@blueharbor.example", "VP Security", "Blue Harbor", "Financial services", "signal", 71, "follows_us", "Follows CausQ"),
    extraLead("ld_lena", "Lena Vogt", "lena.v@orbitel.example", "Head of Network", "Orbitel", "Telecom", "contacted", 76, "active_in_space", "Posted about fabric automation"),
    extraLead("ld_ravi", "Ravi Menon", "ravi.m@stonepath.example", "CIO", "Stonepath", "Technology", "qualified", 80, "hiring", "Hiring a Zero Trust lead"),
    extraLead("ld_sofia", "Sofia Alvarez", "sofia.a@meridianhealth.example", "CISO", "Meridian Health", "Technology", "signal", 69, "active_in_space", "Active in health-tech security"),
    extraLead("ld_ben", "Ben Carter", "ben.c@northline2.example", "Director of Networks", "Northline Rail", "Critical infrastructure", "contacted", 74, "follows_us", "Follows CausQ"),
    extraLead("ld_amira", "Amira Khan", "amira.k@cobalt.example", "VP Infrastructure", "Cobalt Bank", "Financial services", "qualified", 82, "competitor_engagement", "Commented on a competitor thread"),
    extraLead("ld_noah", "Noah Berg", "noah.b@fjord.example", "CTO", "Fjord Cloud", "Technology", "signal", 67, "hiring", "Hiring SRE leadership")
  ];
}
__name(sampleLeads, "sampleLeads");
function extraLead(id, name, email, title, company, industry, stage, score, signalType, detail) {
  return {
    id,
    name,
    email,
    title,
    company,
    domain: `${company.toLowerCase().replace(/\s+/g, "")}.example`,
    industry,
    size: "1500",
    location: "Global",
    linkedin: "",
    stage,
    score,
    reason: `${title} at ${company}. ${detail}.`,
    signals: [{ type: signalType, detail }]
  };
}
__name(extraLead, "extraLead");

// src/website.js
var PRIVATE_HOSTS = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.0\.0\.0|\[::1\])/i;
async function fetchWebsiteText(urlString) {
  const url = normalizeUrl(urlString);
  assertPublicHttpUrl(url);
  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent": "CausQProspecting/1.0 (+https://causq.com)",
      Accept: "text/html,application/xhtml+xml"
    },
    redirect: "follow"
  });
  if (!res.ok) throw new Error(`website fetch failed (${res.status})`);
  const ctype = res.headers.get("content-type") || "";
  if (!/html|text|xml/i.test(ctype) && ctype) {
    throw new Error("website did not return HTML");
  }
  const html = await res.text();
  return {
    url: url.toString(),
    title: extractTitle(html),
    text: htmlToText(html).slice(0, 12e3)
  };
}
__name(fetchWebsiteText, "fetchWebsiteText");
function normalizeUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("website URL is required");
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return new URL(withScheme);
}
__name(normalizeUrl, "normalizeUrl");
function assertPublicHttpUrl(url) {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("only http and https URLs are allowed");
  }
  if (PRIVATE_HOSTS.test(url.hostname) || url.hostname.endsWith(".local")) {
    throw new Error("private or local URLs are not allowed");
  }
}
__name(assertPublicHttpUrl, "assertPublicHttpUrl");
function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1]).trim() : "";
}
__name(extractTitle, "extractTitle");
function htmlToText(html) {
  return decodeEntities(
    html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<noscript[\s\S]*?<\/noscript>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
  );
}
__name(htmlToText, "htmlToText");
function decodeEntities(s) {
  return String(s).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}
__name(decodeEntities, "decodeEntities");
function sampleIcpFromSite(site) {
  const text = `${site.title || ""} ${site.text || ""}`.toLowerCase();
  const quantum = /quantum|pqc|post-quantum/.test(text);
  const network = /network|sase|zero trust|cisco|juniper/.test(text);
  const ai = /\bai\b|artificial intelligence|llm/.test(text);
  return {
    what_we_sell: "Senior engineering services for AI-native operations, network modernization, and quantum-era security.",
    industries: ["Financial services", "Telecom", "Critical infrastructure", "Technology"],
    company_size: "500 to 20,000 employees",
    roles: [
      "CIO",
      "CISO",
      "CTO",
      "VP Infrastructure",
      "Head of Network",
      "Head of Security Architecture"
    ],
    regions: ["Global"],
    pains: [
      ai ? "AI programs stuck in pilots" : "Need a senior delivery partner",
      network ? "Legacy network slowing cloud and AI workloads" : "Fragmented infrastructure programs",
      quantum ? "Harvest-now decrypt-later exposure" : "Security architecture not ready for the next decade"
    ],
    buying_signals: [
      "Hiring for network, security, or AI platform roles",
      "Public cloud or SASE transformation",
      "Job change into a technology leadership seat",
      "Engaged with CausQ or a peer consultancy"
    ],
    value_props: [
      "Engineer-led, vendor-agnostic delivery",
      "One integrated program across AI, network, and security",
      "Documented handover the customer owns"
    ]
  };
}
__name(sampleIcpFromSite, "sampleIcpFromSite");

// src/index.js
var index_default = {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (path === "/api/prospecting/health" || path === "/health") {
        return json({ ok: true, service: "causq-prospecting" }, 200, { origin });
      }
      if (path === "/api/prospecting/unsubscribe") {
        return await handleUnsubscribe(request, env, url, origin);
      }
      if (path === "/api/prospecting/webhooks/calcom" && request.method === "POST") {
        return await handleCalWebhook(request, env, origin);
      }
      const auth = await requireAccess(request, env);
      if (auth.error) return withOrigin(auth.error, origin);
      if (!env.DB) return json({ ok: false, error: "D1 binding DB is missing" }, 500, { origin });
      const workspaceId = env.DEFAULT_WORKSPACE_ID || DEFAULT_WORKSPACE;
      await ensureWorkspace(env.DB, workspaceId, env);
      return await route(request, env, url, path, workspaceId, origin, auth);
    } catch (err) {
      console.error("prospecting worker error", err && err.stack ? err.stack : err);
      return json({ ok: false, error: err && err.message ? err.message : "server error" }, 500, { origin });
    }
  },
  async scheduled(_event, env) {
    if (!env.DB) return;
    const workspaceId = env.DEFAULT_WORKSPACE_ID || DEFAULT_WORKSPACE;
    await ensureWorkspace(env.DB, workspaceId, env);
    await draftFollowups(env, workspaceId);
    await flushSendQueue(env, workspaceId, { max: 3 });
  }
};
async function route(request, env, url, path, workspaceId, origin, auth) {
  const method = request.method;
  const p = path.replace(/^\/api\/prospecting/, "") || "/";
  if (p === "/bootstrap" && method === "GET") {
    const seeded = await seedSampleData(env.DB, workspaceId, env);
    return json({ ok: true, user: auth.email, workspace_id: workspaceId, seeded, config: await publicConfig(env, workspaceId) }, 200, { origin });
  }
  if (p === "/seed" && method === "POST") {
    const seeded = await seedSampleData(env.DB, workspaceId, env, { force: true });
    return json({ ok: true, ...seeded }, 200, { origin });
  }
  if (p === "/dashboard" && method === "GET") return json(await dashboard(env, workspaceId), 200, { origin });
  if (p === "/providers" && method === "GET") {
    return json({ ok: true, providers: listProviders(env), status: await healthStatus(env, workspaceId) }, 200, { origin });
  }
  if (p === "/icp" && method === "GET") return json({ ok: true, icp: await getIcp(env.DB, workspaceId) }, 200, { origin });
  if (p === "/icp" && method === "PUT") return json({ ok: true, icp: await saveIcp(env.DB, workspaceId, await request.json()) }, 200, { origin });
  if (p === "/icp/from-website" && method === "POST") {
    const body = await request.json();
    return json(await icpFromWebsite(env, workspaceId, body.url), 200, { origin });
  }
  if (p === "/leads" && method === "GET") return json({ ok: true, leads: await listLeads(env.DB, workspaceId, url) }, 200, { origin });
  if (p === "/leads" && method === "POST") {
    const body = await request.json();
    const lead = await insertLead(env.DB, workspaceId, normalizeLeadInput({ ...body, source: "manual" }));
    return json({ ok: true, lead }, 200, { origin });
  }
  if (p === "/leads/import" && method === "POST") {
    const body = await request.json();
    const rows = parseCsv(body.csv || "");
    const created = [];
    for (const row of rows) created.push(await insertLead(env.DB, workspaceId, row));
    return json({ ok: true, imported: created.length, leads: created }, 200, { origin });
  }
  if (p === "/score" && method === "POST") return json(await scoreAll(env, workspaceId), 200, { origin });
  if (p === "/drafts" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    return json(await draftAll(env, workspaceId, body), 200, { origin });
  }
  if (p === "/queue" && method === "GET") return json({ ok: true, messages: await reviewQueue(env.DB, workspaceId) }, 200, { origin });
  if (p === "/inbox" && method === "GET") return json({ ok: true, replies: await listReplies(env.DB, workspaceId) }, 200, { origin });
  if (p === "/replies" && method === "POST") {
    const body = await request.json();
    return json(await logReply(env.DB, workspaceId, body), 200, { origin });
  }
  if (p === "/meetings" && method === "GET") return json({ ok: true, meetings: await listMeetings(env.DB, workspaceId) }, 200, { origin });
  if (p === "/campaign" && method === "GET") return json({ ok: true, campaign: await getCampaign(env.DB, workspaceId) }, 200, { origin });
  if (p === "/campaign" && method === "PUT") {
    const body = await request.json();
    return json({ ok: true, campaign: await saveCampaign(env.DB, workspaceId, body) }, 200, { origin });
  }
  if (p === "/settings/test-email" && method === "POST") {
    return json(await sendTestEmail(env, workspaceId), 200, { origin });
  }
  if (p === "/send-queue/flush" && method === "POST") {
    return json(await flushSendQueue(env, workspaceId, { max: 3 }), 200, { origin });
  }
  if (p === "/demo/cal-booking" && method === "POST") {
    const body = await request.json();
    return json(await applyBooking(env.DB, workspaceId, body), 200, { origin });
  }
  if (p === "/demo/run-flow" && method === "POST") {
    return json(await runDemoFlow(env, workspaceId), 200, { origin });
  }
  const leadMatch = p.match(/^\/leads\/([^/]+)(?:\/(enrich|signals|stage))?$/);
  if (leadMatch) {
    const leadId = leadMatch[1];
    const action = leadMatch[2];
    if (!action && method === "GET") return json({ ok: true, lead: await getLead(env.DB, workspaceId, leadId) }, 200, { origin });
    if (action === "enrich" && method === "POST") {
      const body = await request.json().catch(() => ({}));
      return json(await enrichExisting(env, workspaceId, leadId, body.provider || "apollo"), 200, { origin });
    }
    if (action === "signals" && method === "POST") {
      const body = await request.json();
      await addSignal(env.DB, workspaceId, leadId, body.type, body.detail);
      return json({ ok: true, lead: await getLead(env.DB, workspaceId, leadId) }, 200, { origin });
    }
    if (action === "stage" && method === "POST") {
      const body = await request.json();
      await setStage(env.DB, workspaceId, leadId, body.stage);
      return json({ ok: true, lead: await getLead(env.DB, workspaceId, leadId) }, 200, { origin });
    }
  }
  const msgMatch = p.match(/^\/messages\/([^/]+)(?:\/(approve|reject|mark-sent))?$/);
  if (msgMatch) {
    const id = msgMatch[1];
    const action = msgMatch[2];
    if (!action && method === "PATCH") {
      const body = await request.json();
      await env.DB.prepare("UPDATE messages SET subject = COALESCE(?, subject), body = COALESCE(?, body) WHERE id = ? AND workspace_id = ?").bind(body.subject ?? null, body.body ?? null, id, workspaceId).run();
      return json({ ok: true }, 200, { origin });
    }
    if (action === "approve" && method === "POST") return json(await approveMessage(env, workspaceId, id), 200, { origin });
    if (action === "reject" && method === "POST") {
      await env.DB.prepare("UPDATE messages SET status = 'rejected' WHERE id = ? AND workspace_id = ?").bind(id, workspaceId).run();
      return json({ ok: true }, 200, { origin });
    }
    if (action === "mark-sent" && method === "POST") return json(await markLinkedinSent(env, workspaceId, id), 200, { origin });
  }
  return json({ ok: false, error: "not found" }, 404, { origin });
}
__name(route, "route");
async function publicConfig(env, workspaceId) {
  const email = emailProviderStatus(env);
  const llm = await readLlmStatus(env, workspaceId);
  return {
    llm: Boolean(env.LLM_API_KEY),
    llm_status: llm,
    mailersend: Boolean(env.MAILERSEND_API_KEY),
    email_provider: email.provider,
    email_configured: email.configured,
    email_mocked: email.mocked,
    smtp_host: email.host,
    smtp_port: email.port,
    smtp_user: email.user,
    notify_email: env.NOTIFY_EMAIL || "hello@causq.com",
    cal_webhook: Boolean(env.CAL_WEBHOOK_SECRET),
    booking_url: env.CAL_BOOKING_URL || "https://cal.com/causq/30min",
    llm_provider: env.LLM_PROVIDER || "openai",
    access_required: String(env.ACCESS_REQUIRED || "true") !== "false"
  };
}
__name(publicConfig, "publicConfig");
async function healthStatus(env, workspaceId) {
  const config = await publicConfig(env, workspaceId);
  return {
    llm: config.llm_status,
    email: {
      provider: config.email_provider,
      configured: config.email_configured,
      mocked: config.email_mocked,
      host: config.smtp_host,
      user: config.smtp_user
    },
    cal_webhook: {
      configured: config.cal_webhook,
      booking_url: config.booking_url
    }
  };
}
__name(healthStatus, "healthStatus");
function withOrigin(response, origin) {
  const headers = new Headers(response.headers);
  const cors = corsHeaders(origin);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}
__name(withOrigin, "withOrigin");
async function icpFromWebsite(env, workspaceId, url) {
  let site;
  try {
    site = await fetchWebsiteText(url);
  } catch (err) {
    if (String(url || "").includes("causq.com") || !url) {
      site = {
        url: "https://causq.com",
        title: "CausQ",
        text: "CausQ helps technology and security leaders make the enterprise AI-native, modernize the network, and stay secure for the quantum era."
      };
    } else {
      throw err;
    }
  }
  const fallback = sampleIcpFromSite(site);
  const result = await completeJson(env, {
    system: "Extract an ICP from website text for CausQ outbound. Return JSON with keys what_we_sell, industries, company_size, roles, regions, pains, buying_signals, value_props. Arrays for list fields. No em dashes.",
    user: `URL: ${site.url}
Title: ${site.title}
Text:
${site.text}`,
    fallback
  });
  const icp = await saveIcp(env.DB, workspaceId, { ...fallback, ...result.data, source_url: site.url });
  return { ok: true, icp, mocked: result.mocked, site: { url: site.url, title: site.title } };
}
__name(icpFromWebsite, "icpFromWebsite");
async function getIcp(db, workspaceId) {
  const row = await db.prepare("SELECT * FROM icps WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 1").bind(workspaceId).first();
  return row ? hydrateIcp(row) : null;
}
__name(getIcp, "getIcp");
function hydrateIcp(row) {
  return {
    id: row.id,
    source_url: row.source_url,
    what_we_sell: row.what_we_sell,
    industries: asList(row.industries),
    company_size: row.company_size,
    roles: asList(row.roles),
    regions: asList(row.regions),
    pains: asList(row.pains),
    buying_signals: asList(row.buying_signals),
    value_props: asList(row.value_props),
    updated_at: row.updated_at
  };
}
__name(hydrateIcp, "hydrateIcp");
async function saveIcp(db, workspaceId, body) {
  const existing = await db.prepare("SELECT id FROM icps WHERE workspace_id = ? LIMIT 1").bind(workspaceId).first();
  const id = existing?.id || uid("icp");
  const ts = nowIso();
  const payload = [
    body.source_url || "",
    body.what_we_sell || "",
    encodeList(body.industries),
    body.company_size || "",
    encodeList(body.roles),
    encodeList(body.regions),
    encodeList(body.pains),
    encodeList(body.buying_signals),
    encodeList(body.value_props),
    JSON.stringify(body),
    ts
  ];
  if (existing) {
    await db.prepare(
      `UPDATE icps SET source_url=?, what_we_sell=?, industries=?, company_size=?, roles=?, regions=?, pains=?, buying_signals=?, value_props=?, raw_json=?, updated_at=? WHERE id=? AND workspace_id=?`
    ).bind(...payload, id, workspaceId).run();
  } else {
    await db.prepare(
      `INSERT INTO icps (id, workspace_id, source_url, what_we_sell, industries, company_size, roles, regions, pains, buying_signals, value_props, raw_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, workspaceId, ...payload).run();
  }
  return getIcp(db, workspaceId);
}
__name(saveIcp, "saveIcp");
async function listLeads(db, workspaceId, url) {
  const stage = url.searchParams.get("stage");
  let sql = `SELECT l.*, c.name AS company, c.industry, c.domain, c.size AS company_size
             FROM leads l LEFT JOIN companies c ON c.id = l.company_id
             WHERE l.workspace_id = ?`;
  const binds = [workspaceId];
  if (stage) {
    sql += " AND l.stage = ?";
    binds.push(stage);
  }
  sql += " ORDER BY COALESCE(l.score, 0) DESC, l.created_at DESC";
  const { results } = await db.prepare(sql).bind(...binds).all();
  const leads = [];
  for (const row of results || []) {
    leads.push(await attachSignals(db, workspaceId, row));
  }
  return leads;
}
__name(listLeads, "listLeads");
async function getLead(db, workspaceId, leadId) {
  const row = await db.prepare(
    `SELECT l.*, c.name AS company, c.industry, c.domain, c.size AS company_size
       FROM leads l LEFT JOIN companies c ON c.id = l.company_id
       WHERE l.workspace_id = ? AND l.id = ?`
  ).bind(workspaceId, leadId).first();
  if (!row) return null;
  const lead = await attachSignals(db, workspaceId, row);
  const { results: messages } = await db.prepare("SELECT * FROM messages WHERE workspace_id = ? AND lead_id = ? ORDER BY created_at DESC").bind(workspaceId, leadId).all();
  lead.messages = messages || [];
  return lead;
}
__name(getLead, "getLead");
async function attachSignals(db, workspaceId, row) {
  const { results } = await db.prepare("SELECT type, detail, observed_at FROM signals WHERE workspace_id = ? AND lead_id = ?").bind(workspaceId, row.id).all();
  return { ...row, signals: results || [], unsubscribed: Boolean(row.unsubscribed) };
}
__name(attachSignals, "attachSignals");
async function insertLead(db, workspaceId, input) {
  if (!input.name) throw new Error("lead name is required");
  const ts = nowIso();
  let companyId = null;
  if (input.company) {
    companyId = uid("co");
    await db.prepare("INSERT INTO companies (id, workspace_id, name, domain, industry, size, location, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(companyId, workspaceId, input.company, input.domain || "", input.industry || "", input.size || "", input.location || "", ts).run();
  }
  const campaign = await getCampaign(db, workspaceId);
  const id = uid("ld");
  await db.prepare(
    `INSERT INTO leads (id, workspace_id, company_id, campaign_id, name, email, title, linkedin_url, location, stage, unsubscribed, unsubscribe_token, source, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'signal', 0, ?, ?, '', ?, ?)`
  ).bind(
    id,
    workspaceId,
    companyId,
    campaign?.id || "cmp_default",
    input.name,
    input.email || "",
    input.title || "",
    input.linkedin_url || "",
    input.location || "",
    uid("unsub"),
    input.source || "manual",
    ts,
    ts
  ).run();
  for (const signal of input.signals || []) {
    await addSignal(db, workspaceId, id, signal.type, signal.detail);
  }
  return getLead(db, workspaceId, id);
}
__name(insertLead, "insertLead");
async function addSignal(db, workspaceId, leadId, type, detail) {
  if (!type) return;
  await db.prepare("INSERT INTO signals (id, workspace_id, lead_id, type, detail, observed_at) VALUES (?, ?, ?, ?, ?, ?)").bind(uid("sig"), workspaceId, leadId, String(type), detail || "", nowIso()).run();
}
__name(addSignal, "addSignal");
async function setStage(db, workspaceId, leadId, stage) {
  const allowed = ["signal", "qualified", "contacted", "replied", "booked"];
  if (!allowed.includes(stage)) throw new Error("invalid stage");
  await db.prepare("UPDATE leads SET stage = ?, updated_at = ? WHERE id = ? AND workspace_id = ?").bind(stage, nowIso(), leadId, workspaceId).run();
}
__name(setStage, "setStage");
async function scoreAll(env, workspaceId) {
  const icp = await getIcp(env.DB, workspaceId);
  const leads = await listLeads(env.DB, workspaceId, new URL("https://local/"));
  let mocked = false;
  for (const lead of leads) {
    const result = await scoreLead(env, lead, icp, lead.signals);
    mocked = mocked || result.mocked;
    const stage = lead.stage === "signal" && result.score >= 70 ? "qualified" : lead.stage;
    await env.DB.prepare("UPDATE leads SET score = ?, score_reason = ?, stage = ?, updated_at = ? WHERE id = ? AND workspace_id = ?").bind(result.score, result.reason, stage, nowIso(), lead.id, workspaceId).run();
  }
  return { ok: true, scored: leads.length, mocked, leads: await listLeads(env.DB, workspaceId, new URL("https://local/")) };
}
__name(scoreAll, "scoreAll");
async function draftAll(env, workspaceId, body) {
  const icp = await getIcp(env.DB, workspaceId);
  const campaign = await getCampaign(env.DB, workspaceId);
  const bookingUrl = campaign?.booking_url || env.CAL_BOOKING_URL;
  const minScore = Number(body.min_score || 70);
  const leads = (await listLeads(env.DB, workspaceId, new URL("https://local/"))).filter(
    (l) => !l.unsubscribed && (l.score || 0) >= minScore && ["signal", "qualified"].includes(l.stage)
  );
  const created = [];
  let mocked = false;
  for (const lead of leads) {
    const pending = await env.DB.prepare(
      "SELECT id FROM messages WHERE workspace_id = ? AND lead_id = ? AND status IN ('pending_review','approved','draft')"
    ).bind(workspaceId, lead.id).first();
    if (pending) continue;
    const draft = await draftMessages(env, { lead, icp, campaign, kind: "first", bookingUrl });
    mocked = mocked || draft.mocked;
    created.push(await insertMessage(env.DB, workspaceId, lead, campaign, "email", "first", draft.email_subject, draft.email_body));
    created.push(await insertMessage(env.DB, workspaceId, lead, campaign, "linkedin", "first", "", draft.linkedin_body));
  }
  if (campaign?.auto_send) {
    for (const msg of created.filter((m) => m.channel === "email")) {
      await env.DB.prepare("UPDATE messages SET status = 'queued' WHERE id = ? AND workspace_id = ?").bind(msg.id, workspaceId).run();
    }
    await flushSendQueue(env, workspaceId, { max: 3 });
  }
  return { ok: true, drafted: created.length, mocked, auto_send: Boolean(campaign?.auto_send), messages: created };
}
__name(draftAll, "draftAll");
async function insertMessage(db, workspaceId, lead, campaign, channel, kind, subject, body) {
  const id = uid("msg");
  const ts = nowIso();
  await db.prepare(
    `INSERT INTO messages (id, workspace_id, lead_id, campaign_id, channel, kind, subject, body, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?)`
  ).bind(id, workspaceId, lead.id, campaign?.id || null, channel, kind, subject || "", body, ts).run();
  return { id, lead_id: lead.id, channel, kind, subject, body, status: "pending_review" };
}
__name(insertMessage, "insertMessage");
async function reviewQueue(db, workspaceId) {
  const { results } = await db.prepare(
    `SELECT m.*, l.name AS lead_name, l.email, l.title, l.stage, l.linkedin_url, l.score, l.score_reason, c.name AS company
       FROM messages m
       JOIN leads l ON l.id = m.lead_id
       LEFT JOIN companies c ON c.id = l.company_id
       WHERE m.workspace_id = ? AND m.status = 'pending_review'
       ORDER BY COALESCE(l.score, 0) DESC, m.created_at ASC`
  ).bind(workspaceId).all();
  const messages = [];
  for (const row of results || []) {
    const { results: signals } = await db.prepare("SELECT type, detail FROM signals WHERE workspace_id = ? AND lead_id = ?").bind(workspaceId, row.lead_id).all();
    messages.push({ ...row, signals: signals || [] });
  }
  return messages;
}
__name(reviewQueue, "reviewQueue");
async function approveMessage(env, workspaceId, messageId) {
  const msg = await env.DB.prepare("SELECT * FROM messages WHERE id = ? AND workspace_id = ?").bind(messageId, workspaceId).first();
  if (!msg) throw new Error("message not found");
  if (msg.channel === "linkedin") {
    await env.DB.prepare("UPDATE messages SET status = 'approved' WHERE id = ?").bind(messageId).run();
    return { ok: true, assist: true, message: "LinkedIn stays assist-mode. Copy the draft, send it yourself, then mark as sent." };
  }
  return sendApprovedEmail(env, workspaceId, msg);
}
__name(approveMessage, "approveMessage");
async function sendApprovedEmail(env, workspaceId, msg) {
  const lead = await getLead(env.DB, workspaceId, msg.lead_id);
  if (!lead) throw new Error("lead not found");
  if (lead.unsubscribed) {
    await env.DB.prepare("UPDATE messages SET status = 'suppressed' WHERE id = ?").bind(msg.id).run();
    return { ok: false, error: "lead unsubscribed" };
  }
  if (!validEmail(lead.email)) {
    await env.DB.prepare("UPDATE messages SET status = 'blocked' WHERE id = ?").bind(msg.id).run();
    return { ok: false, error: "lead has no valid email" };
  }
  const suppressed = await env.DB.prepare("SELECT email FROM suppressions WHERE workspace_id = ? AND email = ?").bind(workspaceId, lead.email.toLowerCase()).first();
  if (suppressed) {
    await env.DB.prepare("UPDATE messages SET status = 'suppressed' WHERE id = ?").bind(msg.id).run();
    return { ok: false, error: "email is suppressed" };
  }
  const campaign = await getCampaign(env.DB, workspaceId);
  const cap = Number(campaign?.daily_cap || env.DAILY_SEND_CAP || 40);
  const sentToday = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM send_log WHERE workspace_id = ? AND day = ? AND status IN ('sent','mocked')"
  ).bind(workspaceId, dayKey()).first();
  if ((sentToday?.n || 0) >= cap) {
    return { ok: false, error: `daily send cap of ${cap} reached` };
  }
  const unsubUrl = `https://causq.com/api/prospecting/unsubscribe?token=${encodeURIComponent(lead.unsubscribe_token)}`;
  const bookingUrl = campaign?.booking_url || env.CAL_BOOKING_URL;
  const text = `${msg.body}

Book a briefing: ${bookingUrl}

Unsubscribe: ${unsubUrl}`;
  const html = wrapOutreachHtml({ body: msg.body, unsubscribeUrl: unsubUrl, bookingUrl });
  let result;
  try {
    result = await sendEmail(env, {
      to: { email: lead.email, name: lead.name },
      subject: msg.subject || "A note from CausQ",
      text,
      html,
      unsubscribeUrl: unsubUrl
    });
  } catch (err) {
    const detail = err && err.message ? err.message : "send failed";
    await env.DB.prepare("UPDATE messages SET status = 'failed' WHERE id = ?").bind(msg.id).run();
    await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(uid("snd"), workspaceId, lead.id, msg.id, dayKey(), "failed", detail, nowIso()).run();
    return { ok: false, error: detail, kind: err && err.kind ? err.kind : "smtp_error" };
  }
  const status = result.mocked ? "mocked" : "sent";
  const ts = nowIso();
  await env.DB.prepare("UPDATE messages SET status = ?, sent_at = ? WHERE id = ?").bind(status, ts, msg.id).run();
  await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(uid("snd"), workspaceId, lead.id, msg.id, dayKey(), status, result.detail || result.provider || status, ts).run();
  if (lead.stage === "signal" || lead.stage === "qualified") {
    await setStage(env.DB, workspaceId, lead.id, "contacted");
  }
  return { ok: true, mocked: result.mocked, status, provider: result.provider, detail: result.detail };
}
__name(sendApprovedEmail, "sendApprovedEmail");
async function flushSendQueue(env, workspaceId, { max = 3 } = {}) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM messages WHERE workspace_id = ? AND channel = 'email' AND status = 'queued' ORDER BY created_at ASC LIMIT ?`
  ).bind(workspaceId, max).all();
  const sent = [];
  for (const [i, msg] of (results || []).entries()) {
    if (i > 0) await sleep(randomSpacingMs());
    sent.push(await sendApprovedEmail(env, workspaceId, msg));
  }
  return { ok: true, processed: sent.length, results: sent };
}
__name(flushSendQueue, "flushSendQueue");
async function sendTestEmail(env, workspaceId) {
  const to = env.NOTIFY_EMAIL || "hello@causq.com";
  const unsubUrl = "https://causq.com/api/prospecting/unsubscribe?token=test";
  try {
    const result = await sendEmail(env, {
      to: { email: to, name: "CausQ" },
      subject: "CausQ prospecting test email",
      text: "This is a test email from the CausQ prospecting tool.",
      html: wrapOutreachHtml({ body: "This is a test email from the CausQ prospecting tool.", unsubscribeUrl: unsubUrl }),
      unsubscribeUrl: unsubUrl
    });
    await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(uid("snd"), workspaceId, null, null, dayKey(), result.mocked ? "mocked" : "sent", `test email: ${result.detail || result.provider}`, nowIso()).run();
    return { ok: true, ...result, to };
  } catch (err) {
    const detail = err && err.message ? err.message : "test send failed";
    await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(uid("snd"), workspaceId, null, null, dayKey(), "failed", `test email: ${detail}`, nowIso()).run();
    return { ok: false, error: detail, kind: err && err.kind ? err.kind : "smtp_error", to };
  }
}
__name(sendTestEmail, "sendTestEmail");
async function markLinkedinSent(env, workspaceId, messageId) {
  const msg = await env.DB.prepare("SELECT * FROM messages WHERE id = ? AND workspace_id = ?").bind(messageId, workspaceId).first();
  if (!msg) throw new Error("message not found");
  await env.DB.prepare("UPDATE messages SET status = 'sent', sent_at = ? WHERE id = ?").bind(nowIso(), messageId).run();
  const lead = await getLead(env.DB, workspaceId, msg.lead_id);
  if (lead && (lead.stage === "signal" || lead.stage === "qualified")) {
    await setStage(env.DB, workspaceId, lead.id, "contacted");
  }
  return { ok: true };
}
__name(markLinkedinSent, "markLinkedinSent");
async function listReplies(db, workspaceId) {
  const { results } = await db.prepare(
    `SELECT r.*, l.name AS lead_name, l.email, l.stage
       FROM replies r JOIN leads l ON l.id = r.lead_id
       WHERE r.workspace_id = ? ORDER BY r.received_at DESC`
  ).bind(workspaceId).all();
  return results || [];
}
__name(listReplies, "listReplies");
async function logReply(db, workspaceId, body) {
  const leadId = body.lead_id;
  if (!leadId || !body.body) throw new Error("lead_id and body are required");
  await db.prepare("INSERT INTO replies (id, workspace_id, lead_id, channel, body, received_at) VALUES (?, ?, ?, ?, ?, ?)").bind(uid("rpl"), workspaceId, leadId, body.channel || "email", body.body, nowIso()).run();
  await setStage(db, workspaceId, leadId, "replied");
  return { ok: true };
}
__name(logReply, "logReply");
async function listMeetings(db, workspaceId) {
  const { results } = await db.prepare("SELECT * FROM meetings WHERE workspace_id = ? ORDER BY start_at ASC").bind(workspaceId).all();
  return results || [];
}
__name(listMeetings, "listMeetings");
async function getCampaign(db, workspaceId) {
  return db.prepare("SELECT * FROM campaigns WHERE workspace_id = ? ORDER BY created_at ASC LIMIT 1").bind(workspaceId).first();
}
__name(getCampaign, "getCampaign");
async function saveCampaign(db, workspaceId, body) {
  const campaign = await getCampaign(db, workspaceId);
  if (!campaign) throw new Error("campaign missing");
  await db.prepare("UPDATE campaigns SET name = ?, auto_send = ?, daily_cap = ?, booking_url = ? WHERE id = ? AND workspace_id = ?").bind(
    body.name || campaign.name,
    body.auto_send ? 1 : 0,
    Number(body.daily_cap || campaign.daily_cap || 40),
    body.booking_url || campaign.booking_url,
    campaign.id,
    workspaceId
  ).run();
  return getCampaign(db, workspaceId);
}
__name(saveCampaign, "saveCampaign");
async function reconcileBookedLeads(db, workspaceId) {
  await db.prepare(
    `UPDATE leads SET stage = 'booked', updated_at = ?
       WHERE workspace_id = ?
         AND id IN (SELECT lead_id FROM meetings WHERE workspace_id = ? AND lead_id IS NOT NULL AND lead_id != '')
         AND stage != 'booked'`
  ).bind(nowIso(), workspaceId, workspaceId).run();
}
__name(reconcileBookedLeads, "reconcileBookedLeads");
async function dashboard(env, workspaceId) {
  await reconcileBookedLeads(env.DB, workspaceId);
  const leads = await listLeads(env.DB, workspaceId, new URL("https://local/"));
  const meetings = await listMeetings(env.DB, workspaceId);
  const monday = startOfWeekMonday(/* @__PURE__ */ new Date());
  const friday = new Date(monday);
  friday.setUTCDate(monday.getUTCDate() + 5);
  const weekMeetings = meetings.filter((m) => {
    const t = new Date(m.start_at).getTime();
    return t >= monday.getTime() && t < friday.getTime();
  });
  const queue = await reviewQueue(env.DB, workspaceId);
  const campaign = await getCampaign(env.DB, workspaceId);
  const stages = { signal: 0, qualified: 0, contacted: 0, replied: 0, booked: 0 };
  for (const lead of leads) stages[lead.stage] = (stages[lead.stage] || 0) + 1;
  const bookedThisWeek = weekMeetings.length;
  stages.booked = bookedThisWeek;
  const sentToday = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM send_log WHERE workspace_id = ? AND day = ? AND status IN ('sent','mocked')"
  ).bind(workspaceId, dayKey()).first();
  return {
    ok: true,
    workspace_id: workspaceId,
    meetings_this_week: bookedThisWeek,
    booked_this_week: bookedThisWeek,
    week_full: bookedThisWeek >= 8,
    meetings: weekMeetings,
    leads,
    stages,
    queue_count: queue.length,
    emails_sent_today: Number(sentToday?.n || 0),
    daily_cap: Number(campaign?.daily_cap || env.DAILY_SEND_CAP || 40),
    campaign,
    config: await publicConfig(env, workspaceId)
  };
}
__name(dashboard, "dashboard");
async function handleUnsubscribe(request, env, url, origin) {
  const token = url.searchParams.get("token") || "";
  if (!token) return unsubscribePage("Missing unsubscribe token.", origin, 400);
  const lead = await env.DB.prepare("SELECT * FROM leads WHERE unsubscribe_token = ?").bind(token).first();
  if (!lead) return unsubscribePage("This unsubscribe link is not valid.", origin, 404);
  await env.DB.prepare("UPDATE leads SET unsubscribed = 1, updated_at = ? WHERE id = ?").bind(nowIso(), lead.id).run();
  if (lead.email) {
    await env.DB.prepare("INSERT OR REPLACE INTO suppressions (workspace_id, email, reason, created_at) VALUES (?, ?, 'unsubscribe', ?)").bind(lead.workspace_id, lead.email.toLowerCase(), nowIso()).run();
  }
  if (request.method === "POST") return json({ ok: true }, 200, { origin });
  return unsubscribePage("You are unsubscribed from CausQ prospecting emails.", origin, 200);
}
__name(handleUnsubscribe, "handleUnsubscribe");
function unsubscribePage(message, origin, status) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Unsubscribe</title></head>
  <body style="font-family:Instrument Sans,sans-serif;background:#f8fcff;color:#08192b;padding:48px">
  <p>${htmlEscape(message)}</p></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...corsHeaders(origin) } });
}
__name(unsubscribePage, "unsubscribePage");
async function handleCalWebhook(request, env, origin) {
  const raw = await request.text();
  const secret = env.CAL_WEBHOOK_SECRET;
  if (secret) {
    const signature = request.headers.get("X-Cal-Signature-256") || request.headers.get("x-cal-signature-256") || "";
    const expected = await hmacHex(secret, raw);
    if (!timingSafeEqual(signature, expected)) {
      return json({ ok: false, error: "invalid webhook signature" }, 401, { origin });
    }
  }
  const event = parseJsonSafe(raw, null);
  if (!event) return json({ ok: false, error: "invalid JSON" }, 400, { origin });
  if (event.triggerEvent && event.triggerEvent !== "BOOKING_CREATED") {
    return json({ ok: true, ignored: event.triggerEvent }, 200, { origin });
  }
  const payload = event.payload || event;
  const attendee = payload.attendees && payload.attendees[0] || {};
  const workspaceId = env.DEFAULT_WORKSPACE_ID || DEFAULT_WORKSPACE;
  await ensureWorkspace(env.DB, workspaceId, env);
  const result = await applyBooking(env.DB, workspaceId, {
    email: attendee.email,
    name: attendee.name,
    start_at: payload.startTime,
    end_at: payload.endTime,
    title: payload.title,
    cal_uid: payload.uid || payload.bookingId
  });
  return json(result, 200, { origin });
}
__name(handleCalWebhook, "handleCalWebhook");
async function applyBooking(db, workspaceId, body) {
  const email = String(body.email || body.attendee_email || "").trim().toLowerCase();
  let lead = null;
  if (body.lead_id) {
    lead = await db.prepare("SELECT * FROM leads WHERE workspace_id = ? AND id = ?").bind(workspaceId, body.lead_id).first();
  }
  if (!lead && email) {
    lead = await db.prepare("SELECT * FROM leads WHERE workspace_id = ? AND lower(email) = ?").bind(workspaceId, email).first();
  }
  const ts = nowIso();
  const start = body.start_at || body.startTime || ts;
  const calUid = String(body.cal_uid || uid("cal"));
  const existing = await db.prepare("SELECT id FROM meetings WHERE workspace_id = ? AND cal_uid = ?").bind(workspaceId, calUid).first();
  if (!existing) {
    await db.prepare(
      `INSERT INTO meetings (id, workspace_id, lead_id, cal_uid, title, start_at, end_at, attendee_email, attendee_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      uid("mtg"),
      workspaceId,
      lead?.id || null,
      calUid,
      body.title || `Briefing with ${body.name || lead?.name || "guest"}`,
      start,
      body.end_at || null,
      email || lead?.email || "",
      body.name || lead?.name || "",
      ts
    ).run();
  }
  if (lead) await setStage(db, workspaceId, lead.id, "booked");
  return { ok: true, lead_id: lead?.id || null, booked: true };
}
__name(applyBooking, "applyBooking");
async function draftFollowups(env, workspaceId) {
  const campaign = await getCampaign(env.DB, workspaceId);
  const icp = await getIcp(env.DB, workspaceId);
  const leads = (await listLeads(env.DB, workspaceId, new URL("https://local/"))).filter((l) => l.stage === "contacted" && !l.unsubscribed);
  for (const lead of leads) {
    const existing = await env.DB.prepare(
      "SELECT id FROM messages WHERE workspace_id = ? AND lead_id = ? AND kind = 'followup' AND status IN ('pending_review','sent','mocked')"
    ).bind(workspaceId, lead.id).first();
    if (existing) continue;
    const draft = await draftMessages(env, {
      lead,
      icp,
      campaign,
      kind: "followup",
      bookingUrl: campaign?.booking_url || env.CAL_BOOKING_URL
    });
    await insertMessage(env.DB, workspaceId, lead, campaign, "email", "followup", draft.email_subject, draft.email_body);
  }
}
__name(draftFollowups, "draftFollowups");
async function enrichExisting(env, workspaceId, leadId, provider) {
  const lead = await getLead(env.DB, workspaceId, leadId);
  if (!lead) throw new Error("lead not found");
  const enriched = await enrichLead(
    env,
    {
      name: lead.name,
      email: lead.email,
      title: lead.title,
      company: lead.company,
      domain: lead.domain,
      linkedin_url: lead.linkedin_url
    },
    provider
  );
  await env.DB.prepare("UPDATE leads SET email = ?, title = ?, linkedin_url = ?, updated_at = ? WHERE id = ? AND workspace_id = ?").bind(enriched.email || lead.email, enriched.title || lead.title, enriched.linkedin_url || lead.linkedin_url, nowIso(), leadId, workspaceId).run();
  return { ok: true, lead: await getLead(env.DB, workspaceId, leadId), enrichment: enriched.enrichment };
}
__name(enrichExisting, "enrichExisting");
async function runDemoFlow(env, workspaceId) {
  const icp = await icpFromWebsite(env, workspaceId, "https://causq.com");
  const scored = await scoreAll(env, workspaceId);
  const drafts = await draftAll(env, workspaceId, { min_score: 70 });
  const queue = await reviewQueue(env.DB, workspaceId);
  const emailDraft = queue.find((m) => m.channel === "email");
  let send = null;
  if (emailDraft) send = await approveMessage(env, workspaceId, emailDraft.id);
  const lead = emailDraft ? await getLead(env.DB, workspaceId, emailDraft.lead_id) : (await listLeads(env.DB, workspaceId, new URL("https://local/")))[0];
  const start = /* @__PURE__ */ new Date();
  start.setUTCDate(start.getUTCDate() + ((3 - start.getUTCDay() + 7) % 7 || 7));
  start.setUTCHours(11, 0, 0, 0);
  const booking = lead ? await applyBooking(env.DB, workspaceId, {
    lead_id: lead.id,
    email: lead.email,
    name: lead.name,
    start_at: start.toISOString(),
    title: `Briefing with ${lead.name}`,
    cal_uid: uid("demo")
  }) : null;
  return {
    ok: true,
    icp: icp.icp,
    scored: scored.scored,
    drafted: drafts.drafted,
    send,
    booking,
    dashboard: await dashboard(env, workspaceId)
  };
}
__name(runDemoFlow, "runDemoFlow");
export {
  index_default as default
};
