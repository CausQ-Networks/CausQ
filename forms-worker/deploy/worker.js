// ../prospecting-worker/src/smtp.js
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
function dotStuff(raw) {
  return String(raw).replace(/\r?\n/g, "\r\n").split("\r\n").map((line) => line.startsWith(".") ? `.${line}` : line).join("\r\n");
}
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
async function defaultConnect() {
  const mod = await import("cloudflare:sockets");
  return mod.connect;
}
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
async function command(writer, inbox, line, expected, label, allowFail = false) {
  await writer.write(encoder.encode(`${line}\r
`));
  const reply = await inbox.readReply();
  const codes = Array.isArray(expected) ? expected : [expected];
  if (!codes.includes(reply.code) && !allowFail) throw smtpError(reply, label);
  return reply;
}
async function expect(inbox, code, label) {
  const reply = await inbox.readReply();
  if (reply.code !== code) throw smtpError(reply, label);
  return reply;
}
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
function formatAddress(name, email) {
  const cleanEmail = String(email || "").trim();
  const cleanName = String(name || "").replace(/"/g, "");
  return cleanName ? `"${cleanName}" <${cleanEmail}>` : cleanEmail;
}
function encodeHeader(value) {
  const s = String(value || "");
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=`;
}
function rfc2822Date(date) {
  return date.toUTCString().replace("GMT", "+0000");
}
function normalizeBody(value) {
  return String(value || "").replace(/\r?\n/g, "\r\n");
}

// src/index.js
var ALLOWED_ORIGINS = /* @__PURE__ */ new Set(["https://causq.com", "https://www.causq.com"]);
var HONEYPOT_FIELDS = ["website", "hp", "company_url", "fax", "_gotcha"];
var RATE_WINDOW_MS = 10 * 60 * 1e3;
var RATE_MAX = 8;
var rateHits = /* @__PURE__ */ new Map();
var LIMITS = {
  name: 120,
  email: 254,
  company: 160,
  orgsize: 80,
  interest: 160,
  message: 4e3,
  role: 160,
  region: 80,
  link: 400
};
var ROLES = [
  { title: "Principal AI Engineer", team: "AI & Intelligent Ops", location: "Remote" },
  { title: "Network Architect, AI Fabric", team: "Network Modernization", location: "Hybrid" },
  { title: "Post-Quantum Security Consultant", team: "Quantum-era Security", location: "Remote" },
  { title: "Cloud & Edge Platform Engineer", team: "Cloud & Edge", location: "Remote" },
  { title: "Engagement Lead, Enterprise", team: "Delivery", location: "Hybrid" }
];
var index_default = {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (request.method === "GET" && (path === "/api/contact/health" || path === "/health")) {
        return json({ ok: true }, 200, origin);
      }
      if (request.method === "GET" && path === "/api/roles") {
        return json(ROLES, 200, origin);
      }
      if (request.method !== "POST") {
        return json({ ok: false, error: "method not allowed" }, 405, origin);
      }
      const ip = clientIp(request);
      if (!allowRequest(ip)) {
        return json({ ok: false, error: "too many requests, please retry later" }, 429, origin);
      }
      let body;
      try {
        body = await readBody(request);
      } catch {
        return json({ ok: false, error: "invalid request body" }, 400, origin);
      }
      if (honeypotTripped(body)) {
        return json({ ok: true }, 200, origin);
      }
      if (path === "/api/contact") return await handleContact(body, env, origin);
      if (path === "/api/subscribe") return await handleSubscribe(body, env, origin);
      if (path === "/api/apply") return await handleApply(body, env, origin);
      return json({ ok: false, error: "not found" }, 404, origin);
    } catch (err) {
      console.error("forms worker error:", err && err.stack ? err.stack : err);
      return json({ ok: false, error: "upstream error" }, 502, origin);
    }
  }
};
async function handleContact(body, env, origin) {
  const name = clip(body.name, LIMITS.name);
  const email = clip(body.email, LIMITS.email).toLowerCase();
  if (!name || !validEmail(email)) {
    return json({ ok: false, error: "name and a valid email are required" }, 400, origin);
  }
  const company = clip(body.company, LIMITS.company);
  const orgsize = clip(body.orgsize, LIMITS.orgsize);
  const interest = clip(body.interest, LIMITS.interest);
  const message = clip(body.message, LIMITS.message);
  const region = clip(body.region, LIMITS.region);
  const text = `New briefing request from causq.com
------------------------------------
Name:     ${name}
Email:    ${email}
Company:  ${company || "-"}
Size:     ${orgsize || "-"}
Interest: ${interest || "-"}
Region:   ${region || "-"}

Message:
${message || "(none)"}
`;
  const sent = await notifyTeam(env, {
    subject: `New briefing request: ${name}${company ? ` (${company})` : ""}`,
    text,
    replyTo: email
  });
  if (!sent.ok) return json({ ok: false, error: "could not deliver request" }, 502, origin);
  if (optedIn(body)) {
    await maybeMailerLite(env, email, { name, company, interest, message }, env.ML_GROUP_LEADS);
  }
  return json(successPayload(sent), 200, origin);
}
async function handleSubscribe(body, env, origin) {
  const email = clip(body.email, LIMITS.email).toLowerCase();
  if (!validEmail(email)) {
    return json({ ok: false, error: "a valid email is required" }, 400, origin);
  }
  const name = clip(body.name, LIMITS.name);
  const sent = await notifyTeam(env, {
    subject: `New Brief subscriber: ${email}`,
    text: `New "The Brief" signup from causq.com
------------------------------------
Name:  ${name || "-"}
Email: ${email}
`,
    replyTo: email
  });
  if (!sent.ok) return json({ ok: false, error: "could not subscribe" }, 502, origin);
  await maybeMailerLite(env, email, { name }, env.ML_GROUP_BRIEF);
  return json(successPayload(sent, "subscribed"), 200, origin);
}
async function handleApply(body, env, origin) {
  const name = clip(body.name, LIMITS.name);
  const email = clip(body.email, LIMITS.email).toLowerCase();
  if (!name || !validEmail(email)) {
    return json({ ok: false, error: "name and a valid email are required" }, 400, origin);
  }
  const role = clip(body.role, LIMITS.role);
  const region = clip(body.region, LIMITS.region);
  const link = clip(body.link, LIMITS.link);
  const message = clip(body.message, LIMITS.message);
  const sent = await notifyTeam(env, {
    subject: `New application: ${name}${role ? ` (${role})` : ""}`,
    text: `New careers application from causq.com
--------------------------------------
Name:     ${name}
Email:    ${email}
Role:     ${role || "-"}
Work pref:${region ? ` ${region}` : " -"}
Link:     ${link || "-"}

What they'd love to work on:
${message || "(none)"}
`,
    replyTo: email
  });
  if (!sent.ok) return json({ ok: false, error: "could not deliver application" }, 502, origin);
  if (optedIn(body)) {
    await maybeMailerLite(env, email, { name, role, region, message }, env.ML_GROUP_CAREERS);
  }
  return json(successPayload(sent, "received"), 200, origin);
}
async function notifyTeam(env, { subject, text, replyTo }) {
  const fromEmail = env.FROM_EMAIL || "hello@causq.com";
  const fromName = env.FROM_NAME || "CausQ";
  const toEmail = env.NOTIFY_EMAIL || fromEmail;
  if (!env.SMTP_PASSWORD) {
    console.warn(`SMTP_PASSWORD missing, mocked send '${subject}' to ${toEmail}`);
    return { ok: true, mocked: true };
  }
  const built = buildRfc5322({
    fromEmail,
    fromName,
    toEmail,
    toName: "CausQ",
    subject,
    text,
    html: `<pre style="font-family:ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap">${escapeHtml(text)}</pre>`,
    replyTo
  });
  try {
    const result = await sendSmtpMail(env, {
      fromEmail,
      toEmail,
      raw: built.raw,
      messageId: built.messageId
    });
    return { ok: true, mocked: Boolean(result && result.mocked) };
  } catch (err) {
    console.error("SMTP send failed:", err && err.message ? err.message : err);
    return { ok: false };
  }
}
async function maybeMailerLite(env, email, fields, groupId) {
  if (!env.MAILERLITE_API_KEY) return;
  try {
    const payload = { email, fields: compact(fields) };
    if (groupId) payload.groups = [String(groupId)];
    const res = await fetch("https://connect.mailerlite.com/api/subscribers", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.MAILERLITE_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const t = await res.text();
      console.error(`MailerLite ${res.status}: ${t.slice(0, 300)}`);
    }
  } catch (err) {
    console.error("MailerLite skipped:", err && err.message ? err.message : err);
  }
}
function successPayload(sent, message) {
  const out = { ok: true };
  if (message) out.message = message;
  if (sent && sent.mocked) out.mocked = true;
  return out;
}
function optedIn(body) {
  const raw = String(body.newsletter || body.opt_in || body.optin || body.subscribe || "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}
async function readBody(request) {
  const ct = String(request.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    const data = await request.json();
    return data && typeof data === "object" ? data : {};
  }
  if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
    const form = await request.formData();
    return Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  }
  const text = await request.text();
  if (!text) return {};
  try {
    const data = JSON.parse(text);
    return data && typeof data === "object" ? data : {};
  } catch {
    return Object.fromEntries(new URLSearchParams(text).entries());
  }
}
function honeypotTripped(body) {
  return HONEYPOT_FIELDS.some((field) => String(body[field] || "").trim());
}
function allowRequest(ip) {
  const now = Date.now();
  const key = ip || "unknown";
  const recent = (rateHits.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) {
    rateHits.set(key, recent);
    return false;
  }
  recent.push(now);
  rateHits.set(key, recent);
  if (rateHits.size > 5e3) {
    for (const [storedIp, times] of rateHits) {
      const kept = times.filter((t) => now - t < RATE_WINDOW_MS);
      if (!kept.length) rateHits.delete(storedIp);
      else rateHits.set(storedIp, kept);
    }
  }
  return true;
}
function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("cf-connecting-ip") || (request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() || "unknown";
}
function clip(value, max) {
  const s = value == null ? "" : String(value).trim();
  return s.length > max ? s.slice(0, max) : s;
}
function compact(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== void 0 && v !== "") out[k] = v;
  }
  return out;
}
function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}
function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.has(origin) ? origin : "https://causq.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin"
  };
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin)
    }
  });
}
export {
  index_default as default
};
