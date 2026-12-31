/* ============================================================================
   CausQ forms Worker (causq-forms)
   POST /api/contact, /api/subscribe, /api/apply
   GET  /api/contact/health, /api/roles
   SMTP via the shared Zoho implementation in prospecting-worker/src/smtp.js
============================================================================ */

import { buildRfc5322, sendSmtpMail } from "../../prospecting-worker/src/smtp.js";

const ALLOWED_ORIGINS = new Set(["https://causq.com", "https://www.causq.com"]);
const HONEYPOT_FIELDS = ["website", "hp", "company_url", "fax", "_gotcha"];
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 8;
const rateHits = new Map();

const LIMITS = {
  name: 120,
  email: 254,
  company: 160,
  orgsize: 80,
  interest: 160,
  message: 4000,
  role: 160,
  region: 80,
  link: 400,
};

const ROLES = [
  { title: "Principal AI Engineer", team: "AI & Intelligent Ops", location: "Remote" },
  { title: "Network Architect, AI Fabric", team: "Network Modernization", location: "Hybrid" },
  { title: "Post-Quantum Security Consultant", team: "Quantum-era Security", location: "Remote" },
  { title: "Cloud & Edge Platform Engineer", team: "Cloud & Edge", location: "Remote" },
  { title: "Engagement Lead, Enterprise", team: "Delivery", location: "Hybrid" },
];

export default {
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
  },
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

  const text =
    `New briefing request from causq.com\n` +
    `------------------------------------\n` +
    `Name:     ${name}\n` +
    `Email:    ${email}\n` +
    `Company:  ${company || "-"}\n` +
    `Size:     ${orgsize || "-"}\n` +
    `Interest: ${interest || "-"}\n` +
    `Region:   ${region || "-"}\n\n` +
    `Message:\n${message || "(none)"}\n`;

  const sent = await notifyTeam(env, {
    subject: `New briefing request: ${name}${company ? ` (${company})` : ""}`,
    text,
    replyTo: email,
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
    text:
      `New "The Brief" signup from causq.com\n` +
      `------------------------------------\n` +
      `Name:  ${name || "-"}\n` +
      `Email: ${email}\n`,
    replyTo: email,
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
    text:
      `New careers application from causq.com\n` +
      `--------------------------------------\n` +
      `Name:     ${name}\n` +
      `Email:    ${email}\n` +
      `Role:     ${role || "-"}\n` +
      `Work pref:${region ? ` ${region}` : " -"}\n` +
      `Link:     ${link || "-"}\n\n` +
      `What they'd love to work on:\n${message || "(none)"}\n`,
    replyTo: email,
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
    replyTo,
  });
  try {
    const result = await sendSmtpMail(env, {
      fromEmail,
      toEmail,
      raw: built.raw,
      messageId: built.messageId,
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
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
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
  if (rateHits.size > 5000) {
    for (const [storedIp, times] of rateHits) {
      const kept = times.filter((t) => now - t < RATE_WINDOW_MS);
      if (!kept.length) rateHits.delete(storedIp);
      else rateHits.set(storedIp, kept);
    }
  }
  return true;
}

function clientIp(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("cf-connecting-ip") ||
    (request.headers.get("X-Forwarded-For") || "").split(",")[0].trim() ||
    "unknown"
  );
}

function clip(value, max) {
  const s = value == null ? "" : String(value).trim();
  return s.length > max ? s.slice(0, max) : s;
}

function compact(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined && v !== "") out[k] = v;
  }
  return out;
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.has(origin) ? origin : "https://causq.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin),
    },
  });
}
