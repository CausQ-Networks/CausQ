import { requireAccess } from "./auth.js";
import { completeJson, readLlmStatus } from "./llm.js";
import { emailProviderStatus, sendEmail, wrapOutreachHtml } from "./mail.js";
import { randomSpacingMs, sleep } from "./smtp.js";
import { draftMessages, scoreLead } from "./pipeline.js";
import { enrichLead, listProviders, normalizeLeadInput, parseCsv } from "./providers.js";
import { DEFAULT_WORKSPACE, ensureWorkspace, seedSampleData } from "./seed.js";
import {
  asList,
  corsHeaders,
  dayKey,
  encodeList,
  hmacHex,
  htmlEscape,
  json,
  nowIso,
  parseJsonSafe,
  startOfWeekMonday,
  timingSafeEqual,
  uid,
  validEmail,
} from "./util.js";
import { fetchWebsiteText, sampleIcpFromSite } from "./website.js";

export default {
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
  },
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
      await env.DB.prepare("UPDATE messages SET subject = COALESCE(?, subject), body = COALESCE(?, body) WHERE id = ? AND workspace_id = ?")
        .bind(body.subject ?? null, body.body ?? null, id, workspaceId)
        .run();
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
    access_required: String(env.ACCESS_REQUIRED || "true") !== "false",
  };
}

async function healthStatus(env, workspaceId) {
  const config = await publicConfig(env, workspaceId);
  return {
    llm: config.llm_status,
    email: {
      provider: config.email_provider,
      configured: config.email_configured,
      mocked: config.email_mocked,
      host: config.smtp_host,
      user: config.smtp_user,
    },
    cal_webhook: {
      configured: config.cal_webhook,
      booking_url: config.booking_url,
    },
  };
}

function withOrigin(response, origin) {
  const headers = new Headers(response.headers);
  const cors = corsHeaders(origin);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}

async function icpFromWebsite(env, workspaceId, url) {
  let site;
  try {
    site = await fetchWebsiteText(url);
  } catch (err) {
    if (String(url || "").includes("causq.com") || !url) {
      site = {
        url: "https://causq.com",
        title: "CausQ",
        text: "CausQ helps technology and security leaders make the enterprise AI-native, modernize the network, and stay secure for the quantum era.",
      };
    } else {
      throw err;
    }
  }
  const fallback = sampleIcpFromSite(site);
  const result = await completeJson(env, {
    system:
      "Extract an ICP from website text for CausQ outbound. Return JSON with keys what_we_sell, industries, company_size, roles, regions, pains, buying_signals, value_props. Arrays for list fields. No em dashes.",
    user: `URL: ${site.url}\nTitle: ${site.title}\nText:\n${site.text}`,
    fallback,
  });
  const icp = await saveIcp(env.DB, workspaceId, { ...fallback, ...result.data, source_url: site.url });
  return { ok: true, icp, mocked: result.mocked, site: { url: site.url, title: site.title } };
}

async function getIcp(db, workspaceId) {
  const row = await db.prepare("SELECT * FROM icps WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 1").bind(workspaceId).first();
  return row ? hydrateIcp(row) : null;
}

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
    updated_at: row.updated_at,
  };
}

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
    ts,
  ];
  if (existing) {
    await db
      .prepare(
        `UPDATE icps SET source_url=?, what_we_sell=?, industries=?, company_size=?, roles=?, regions=?, pains=?, buying_signals=?, value_props=?, raw_json=?, updated_at=? WHERE id=? AND workspace_id=?`
      )
      .bind(...payload, id, workspaceId)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO icps (id, workspace_id, source_url, what_we_sell, industries, company_size, roles, regions, pains, buying_signals, value_props, raw_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, workspaceId, ...payload)
      .run();
  }
  return getIcp(db, workspaceId);
}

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

async function getLead(db, workspaceId, leadId) {
  const row = await db
    .prepare(
      `SELECT l.*, c.name AS company, c.industry, c.domain, c.size AS company_size
       FROM leads l LEFT JOIN companies c ON c.id = l.company_id
       WHERE l.workspace_id = ? AND l.id = ?`
    )
    .bind(workspaceId, leadId)
    .first();
  if (!row) return null;
  const lead = await attachSignals(db, workspaceId, row);
  const { results: messages } = await db
    .prepare("SELECT * FROM messages WHERE workspace_id = ? AND lead_id = ? ORDER BY created_at DESC")
    .bind(workspaceId, leadId)
    .all();
  lead.messages = messages || [];
  return lead;
}

async function attachSignals(db, workspaceId, row) {
  const { results } = await db
    .prepare("SELECT type, detail, observed_at FROM signals WHERE workspace_id = ? AND lead_id = ?")
    .bind(workspaceId, row.id)
    .all();
  return { ...row, signals: results || [], unsubscribed: Boolean(row.unsubscribed) };
}

async function insertLead(db, workspaceId, input) {
  if (!input.name) throw new Error("lead name is required");
  const ts = nowIso();
  let companyId = null;
  if (input.company) {
    companyId = uid("co");
    await db
      .prepare("INSERT INTO companies (id, workspace_id, name, domain, industry, size, location, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(companyId, workspaceId, input.company, input.domain || "", input.industry || "", input.size || "", input.location || "", ts)
      .run();
  }
  const campaign = await getCampaign(db, workspaceId);
  const id = uid("ld");
  await db
    .prepare(
      `INSERT INTO leads (id, workspace_id, company_id, campaign_id, name, email, title, linkedin_url, location, stage, unsubscribed, unsubscribe_token, source, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'signal', 0, ?, ?, '', ?, ?)`
    )
    .bind(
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
    )
    .run();
  for (const signal of input.signals || []) {
    await addSignal(db, workspaceId, id, signal.type, signal.detail);
  }
  return getLead(db, workspaceId, id);
}

async function addSignal(db, workspaceId, leadId, type, detail) {
  if (!type) return;
  await db
    .prepare("INSERT INTO signals (id, workspace_id, lead_id, type, detail, observed_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(uid("sig"), workspaceId, leadId, String(type), detail || "", nowIso())
    .run();
}

async function setStage(db, workspaceId, leadId, stage) {
  const allowed = ["signal", "qualified", "contacted", "replied", "booked"];
  if (!allowed.includes(stage)) throw new Error("invalid stage");
  await db.prepare("UPDATE leads SET stage = ?, updated_at = ? WHERE id = ? AND workspace_id = ?").bind(stage, nowIso(), leadId, workspaceId).run();
}

async function scoreAll(env, workspaceId) {
  const icp = await getIcp(env.DB, workspaceId);
  const leads = await listLeads(env.DB, workspaceId, new URL("https://local/"));
  let mocked = false;
  for (const lead of leads) {
    const result = await scoreLead(env, lead, icp, lead.signals);
    mocked = mocked || result.mocked;
    const stage = lead.stage === "signal" && result.score >= 70 ? "qualified" : lead.stage;
    await env.DB.prepare("UPDATE leads SET score = ?, score_reason = ?, stage = ?, updated_at = ? WHERE id = ? AND workspace_id = ?")
      .bind(result.score, result.reason, stage, nowIso(), lead.id, workspaceId)
      .run();
  }
  return { ok: true, scored: leads.length, mocked, leads: await listLeads(env.DB, workspaceId, new URL("https://local/")) };
}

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
    )
      .bind(workspaceId, lead.id)
      .first();
    if (pending) continue;
    const draft = await draftMessages(env, { lead, icp, campaign, kind: "first", bookingUrl });
    mocked = mocked || draft.mocked;
    created.push(await insertMessage(env.DB, workspaceId, lead, campaign, "email", "first", draft.email_subject, draft.email_body));
    created.push(await insertMessage(env.DB, workspaceId, lead, campaign, "linkedin", "first", "", draft.linkedin_body));
  }
  if (campaign?.auto_send) {
    for (const msg of created.filter((m) => m.channel === "email")) {
      await env.DB.prepare("UPDATE messages SET status = 'queued' WHERE id = ? AND workspace_id = ?")
        .bind(msg.id, workspaceId)
        .run();
    }
    await flushSendQueue(env, workspaceId, { max: 3 });
  }
  return { ok: true, drafted: created.length, mocked, auto_send: Boolean(campaign?.auto_send), messages: created };
}

async function insertMessage(db, workspaceId, lead, campaign, channel, kind, subject, body) {
  const id = uid("msg");
  const ts = nowIso();
  await db
    .prepare(
      `INSERT INTO messages (id, workspace_id, lead_id, campaign_id, channel, kind, subject, body, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?)`
    )
    .bind(id, workspaceId, lead.id, campaign?.id || null, channel, kind, subject || "", body, ts)
    .run();
  return { id, lead_id: lead.id, channel, kind, subject, body, status: "pending_review" };
}

async function reviewQueue(db, workspaceId) {
  const { results } = await db
    .prepare(
      `SELECT m.*, l.name AS lead_name, l.email, l.title, l.stage, l.linkedin_url, l.score, l.score_reason, c.name AS company
       FROM messages m
       JOIN leads l ON l.id = m.lead_id
       LEFT JOIN companies c ON c.id = l.company_id
       WHERE m.workspace_id = ? AND m.status = 'pending_review'
       ORDER BY COALESCE(l.score, 0) DESC, m.created_at ASC`
    )
    .bind(workspaceId)
    .all();
  const messages = [];
  for (const row of results || []) {
    const { results: signals } = await db
      .prepare("SELECT type, detail FROM signals WHERE workspace_id = ? AND lead_id = ?")
      .bind(workspaceId, row.lead_id)
      .all();
    messages.push({ ...row, signals: signals || [] });
  }
  return messages;
}

async function approveMessage(env, workspaceId, messageId) {
  const msg = await env.DB.prepare("SELECT * FROM messages WHERE id = ? AND workspace_id = ?").bind(messageId, workspaceId).first();
  if (!msg) throw new Error("message not found");
  if (msg.channel === "linkedin") {
    await env.DB.prepare("UPDATE messages SET status = 'approved' WHERE id = ?").bind(messageId).run();
    return { ok: true, assist: true, message: "LinkedIn stays assist-mode. Copy the draft, send it yourself, then mark as sent." };
  }
  return sendApprovedEmail(env, workspaceId, msg);
}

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
  const suppressed = await env.DB.prepare("SELECT email FROM suppressions WHERE workspace_id = ? AND email = ?")
    .bind(workspaceId, lead.email.toLowerCase())
    .first();
  if (suppressed) {
    await env.DB.prepare("UPDATE messages SET status = 'suppressed' WHERE id = ?").bind(msg.id).run();
    return { ok: false, error: "email is suppressed" };
  }

  const campaign = await getCampaign(env.DB, workspaceId);
  const cap = Number(campaign?.daily_cap || env.DAILY_SEND_CAP || 40);
  const sentToday = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM send_log WHERE workspace_id = ? AND day = ? AND status IN ('sent','mocked')"
  )
    .bind(workspaceId, dayKey())
    .first();
  if ((sentToday?.n || 0) >= cap) {
    return { ok: false, error: `daily send cap of ${cap} reached` };
  }

  const unsubUrl = `https://causq.com/api/prospecting/unsubscribe?token=${encodeURIComponent(lead.unsubscribe_token)}`;
  const bookingUrl = campaign?.booking_url || env.CAL_BOOKING_URL;
  const text = `${msg.body}\n\nBook a briefing: ${bookingUrl}\n\nUnsubscribe: ${unsubUrl}`;
  const html = wrapOutreachHtml({ body: msg.body, unsubscribeUrl: unsubUrl, bookingUrl });
  let result;
  try {
    result = await sendEmail(env, {
      to: { email: lead.email, name: lead.name },
      subject: msg.subject || "A note from CausQ",
      text,
      html,
      unsubscribeUrl: unsubUrl,
    });
  } catch (err) {
    const detail = err && err.message ? err.message : "send failed";
    await env.DB.prepare("UPDATE messages SET status = 'failed' WHERE id = ?").bind(msg.id).run();
    await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(uid("snd"), workspaceId, lead.id, msg.id, dayKey(), "failed", detail, nowIso())
      .run();
    return { ok: false, error: detail, kind: err && err.kind ? err.kind : "smtp_error" };
  }

  const status = result.mocked ? "mocked" : "sent";
  const ts = nowIso();
  await env.DB.prepare("UPDATE messages SET status = ?, sent_at = ? WHERE id = ?").bind(status, ts, msg.id).run();
  await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(uid("snd"), workspaceId, lead.id, msg.id, dayKey(), status, result.detail || result.provider || status, ts)
    .run();
  if (lead.stage === "signal" || lead.stage === "qualified") {
    await setStage(env.DB, workspaceId, lead.id, "contacted");
  }
  return { ok: true, mocked: result.mocked, status, provider: result.provider, detail: result.detail };
}

async function flushSendQueue(env, workspaceId, { max = 3 } = {}) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM messages WHERE workspace_id = ? AND channel = 'email' AND status = 'queued' ORDER BY created_at ASC LIMIT ?`
  )
    .bind(workspaceId, max)
    .all();
  const sent = [];
  for (const [i, msg] of (results || []).entries()) {
    if (i > 0) await sleep(randomSpacingMs());
    sent.push(await sendApprovedEmail(env, workspaceId, msg));
  }
  return { ok: true, processed: sent.length, results: sent };
}

async function sendTestEmail(env, workspaceId) {
  const to = env.NOTIFY_EMAIL || "hello@causq.com";
  const unsubUrl = "https://causq.com/api/prospecting/unsubscribe?token=test";
  try {
    const result = await sendEmail(env, {
      to: { email: to, name: "CausQ" },
      subject: "CausQ prospecting test email",
      text: "This is a test email from the CausQ prospecting tool.",
      html: wrapOutreachHtml({ body: "This is a test email from the CausQ prospecting tool.", unsubscribeUrl: unsubUrl }),
      unsubscribeUrl: unsubUrl,
    });
    await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(uid("snd"), workspaceId, null, null, dayKey(), result.mocked ? "mocked" : "sent", `test email: ${result.detail || result.provider}`, nowIso())
      .run();
    return { ok: true, ...result, to };
  } catch (err) {
    const detail = err && err.message ? err.message : "test send failed";
    await env.DB.prepare("INSERT INTO send_log (id, workspace_id, lead_id, message_id, day, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(uid("snd"), workspaceId, null, null, dayKey(), "failed", `test email: ${detail}`, nowIso())
      .run();
    return { ok: false, error: detail, kind: err && err.kind ? err.kind : "smtp_error", to };
  }
}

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

async function listReplies(db, workspaceId) {
  const { results } = await db
    .prepare(
      `SELECT r.*, l.name AS lead_name, l.email, l.stage
       FROM replies r JOIN leads l ON l.id = r.lead_id
       WHERE r.workspace_id = ? ORDER BY r.received_at DESC`
    )
    .bind(workspaceId)
    .all();
  return results || [];
}

async function logReply(db, workspaceId, body) {
  const leadId = body.lead_id;
  if (!leadId || !body.body) throw new Error("lead_id and body are required");
  await db
    .prepare("INSERT INTO replies (id, workspace_id, lead_id, channel, body, received_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(uid("rpl"), workspaceId, leadId, body.channel || "email", body.body, nowIso())
    .run();
  await setStage(db, workspaceId, leadId, "replied");
  return { ok: true };
}

async function listMeetings(db, workspaceId) {
  const { results } = await db.prepare("SELECT * FROM meetings WHERE workspace_id = ? ORDER BY start_at ASC").bind(workspaceId).all();
  return results || [];
}

async function getCampaign(db, workspaceId) {
  return db.prepare("SELECT * FROM campaigns WHERE workspace_id = ? ORDER BY created_at ASC LIMIT 1").bind(workspaceId).first();
}

async function saveCampaign(db, workspaceId, body) {
  const campaign = await getCampaign(db, workspaceId);
  if (!campaign) throw new Error("campaign missing");
  await db
    .prepare("UPDATE campaigns SET name = ?, auto_send = ?, daily_cap = ?, booking_url = ? WHERE id = ? AND workspace_id = ?")
    .bind(
      body.name || campaign.name,
      body.auto_send ? 1 : 0,
      Number(body.daily_cap || campaign.daily_cap || 40),
      body.booking_url || campaign.booking_url,
      campaign.id,
      workspaceId
    )
    .run();
  return getCampaign(db, workspaceId);
}

async function reconcileBookedLeads(db, workspaceId) {
  // A calendar meeting is the source of truth for Booked. Keep lead.stage in sync.
  await db
    .prepare(
      `UPDATE leads SET stage = 'booked', updated_at = ?
       WHERE workspace_id = ?
         AND id IN (SELECT lead_id FROM meetings WHERE workspace_id = ? AND lead_id IS NOT NULL AND lead_id != '')
         AND stage != 'booked'`
    )
    .bind(nowIso(), workspaceId, workspaceId)
    .run();
}

async function dashboard(env, workspaceId) {
  await reconcileBookedLeads(env.DB, workspaceId);
  const leads = await listLeads(env.DB, workspaceId, new URL("https://local/"));
  const meetings = await listMeetings(env.DB, workspaceId);
  const monday = startOfWeekMonday(new Date());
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
  // Counter and Booked card both read this week's meetings.
  const bookedThisWeek = weekMeetings.length;
  stages.booked = bookedThisWeek;
  const sentToday = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM send_log WHERE workspace_id = ? AND day = ? AND status IN ('sent','mocked')"
  )
    .bind(workspaceId, dayKey())
    .first();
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
    config: await publicConfig(env, workspaceId),
  };
}

async function handleUnsubscribe(request, env, url, origin) {
  const token = url.searchParams.get("token") || "";
  if (!token) return unsubscribePage("Missing unsubscribe token.", origin, 400);
  const lead = await env.DB.prepare("SELECT * FROM leads WHERE unsubscribe_token = ?").bind(token).first();
  if (!lead) return unsubscribePage("This unsubscribe link is not valid.", origin, 404);
  await env.DB.prepare("UPDATE leads SET unsubscribed = 1, updated_at = ? WHERE id = ?").bind(nowIso(), lead.id).run();
  if (lead.email) {
    await env.DB.prepare("INSERT OR REPLACE INTO suppressions (workspace_id, email, reason, created_at) VALUES (?, ?, 'unsubscribe', ?)")
      .bind(lead.workspace_id, lead.email.toLowerCase(), nowIso())
      .run();
  }
  if (request.method === "POST") return json({ ok: true }, 200, { origin });
  return unsubscribePage("You are unsubscribed from CausQ prospecting emails.", origin, 200);
}

function unsubscribePage(message, origin, status) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Unsubscribe</title></head>
  <body style="font-family:Instrument Sans,sans-serif;background:#f8fcff;color:#08192b;padding:48px">
  <p>${htmlEscape(message)}</p></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...corsHeaders(origin) } });
}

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
  const attendee = (payload.attendees && payload.attendees[0]) || {};
  const workspaceId = env.DEFAULT_WORKSPACE_ID || DEFAULT_WORKSPACE;
  await ensureWorkspace(env.DB, workspaceId, env);
  const result = await applyBooking(env.DB, workspaceId, {
    email: attendee.email,
    name: attendee.name,
    start_at: payload.startTime,
    end_at: payload.endTime,
    title: payload.title,
    cal_uid: payload.uid || payload.bookingId,
  });
  return json(result, 200, { origin });
}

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
    await db
      .prepare(
        `INSERT INTO meetings (id, workspace_id, lead_id, cal_uid, title, start_at, end_at, attendee_email, attendee_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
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
      )
      .run();
  }
  if (lead) await setStage(db, workspaceId, lead.id, "booked");
  return { ok: true, lead_id: lead?.id || null, booked: true };
}

async function draftFollowups(env, workspaceId) {
  const campaign = await getCampaign(env.DB, workspaceId);
  const icp = await getIcp(env.DB, workspaceId);
  const leads = (await listLeads(env.DB, workspaceId, new URL("https://local/"))).filter((l) => l.stage === "contacted" && !l.unsubscribed);
  for (const lead of leads) {
    const existing = await env.DB.prepare(
      "SELECT id FROM messages WHERE workspace_id = ? AND lead_id = ? AND kind = 'followup' AND status IN ('pending_review','sent','mocked')"
    )
      .bind(workspaceId, lead.id)
      .first();
    if (existing) continue;
    const draft = await draftMessages(env, {
      lead,
      icp,
      campaign,
      kind: "followup",
      bookingUrl: campaign?.booking_url || env.CAL_BOOKING_URL,
    });
    await insertMessage(env.DB, workspaceId, lead, campaign, "email", "followup", draft.email_subject, draft.email_body);
  }
}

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
      linkedin_url: lead.linkedin_url,
    },
    provider
  );
  await env.DB.prepare("UPDATE leads SET email = ?, title = ?, linkedin_url = ?, updated_at = ? WHERE id = ? AND workspace_id = ?")
    .bind(enriched.email || lead.email, enriched.title || lead.title, enriched.linkedin_url || lead.linkedin_url, nowIso(), leadId, workspaceId)
    .run();
  return { ok: true, lead: await getLead(env.DB, workspaceId, leadId), enrichment: enriched.enrichment };
}

async function runDemoFlow(env, workspaceId) {
  const icp = await icpFromWebsite(env, workspaceId, "https://causq.com");
  const scored = await scoreAll(env, workspaceId);
  const drafts = await draftAll(env, workspaceId, { min_score: 70 });
  const queue = await reviewQueue(env.DB, workspaceId);
  const emailDraft = queue.find((m) => m.channel === "email");
  let send = null;
  if (emailDraft) send = await approveMessage(env, workspaceId, emailDraft.id);
  const lead = emailDraft ? await getLead(env.DB, workspaceId, emailDraft.lead_id) : (await listLeads(env.DB, workspaceId, new URL("https://local/")))[0];
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + ((3 - start.getUTCDay() + 7) % 7 || 7));
  start.setUTCHours(11, 0, 0, 0);
  const booking = lead
    ? await applyBooking(env.DB, workspaceId, {
        lead_id: lead.id,
        email: lead.email,
        name: lead.name,
        start_at: start.toISOString(),
        title: `Briefing with ${lead.name}`,
        cal_uid: uid("demo"),
      })
    : null;
  return {
    ok: true,
    icp: icp.icp,
    scored: scored.scored,
    drafted: drafts.drafted,
    send,
    booking,
    dashboard: await dashboard(env, workspaceId),
  };
}
