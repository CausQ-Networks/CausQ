const API_ROOT =
  location.hostname === "localhost" || location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:8788"
    : "";

const state = {
  view: "dashboard",
  dashboard: null,
  icp: null,
  leads: [],
  queue: [],
  replies: [],
  campaign: null,
  providers: [],
};

const titles = {
  dashboard: ["Auto-meeting booker", "This week’s pipeline"],
  icp: ["Ideal customer", "ICP from the website"],
  leads: ["Lead sourcing", "People, companies, signals"],
  queue: ["Approve before send", "Review queue"],
  inbox: ["Replies", "Unified inbox"],
  settings: ["Campaign", "Send mode and caps"],
};

function isLocalHost() {
  return location.hostname === "localhost" || location.hostname === "127.0.0.1";
}

async function api(path, options = {}) {
  const res = await fetch(`${API_ROOT}/api/prospecting${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.reason = data.reason || data.error || `Request failed (${res.status})`;
    throw err;
  }
  return data;
}

function banner(text, isError) {
  const el = document.getElementById("banner");
  el.hidden = !text;
  el.textContent = text || "";
  el.style.borderColor = isError ? "#f0b4b4" : "";
}

function showBootError(err) {
  const el = document.getElementById("banner");
  el.hidden = false;
  el.style.borderColor = "#f0b4b4";
  if (err && err.status === 401 && !isLocalHost()) {
    el.innerHTML =
      'Your sign-in expired. Reload to sign in again. <button class="btn small" type="button" id="btnReloadAuth">Reload</button>';
    const btn = document.getElementById("btnReloadAuth");
    if (btn) btn.onclick = () => location.reload();
    return;
  }
  const reason = (err && (err.reason || err.message)) || "unknown error";
  if (isLocalHost()) {
    el.textContent = `Couldn't reach the prospecting service: ${reason}. Start the prospecting Worker on port 8788.`;
    return;
  }
  el.textContent = `Couldn't reach the prospecting service: ${reason}`;
}

function setView(view) {
  state.view = view;
  document.querySelectorAll(".nav button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
  document.querySelectorAll(".view").forEach((el) => {
    el.hidden = el.id !== `view-${view}`;
  });
  document.getElementById("viewKicker").textContent = titles[view][0];
  document.getElementById("viewTitle").textContent = titles[view][1];
  render();
}

async function refresh() {
  const [dash, icp, leads, queue, inbox, campaign, providers] = await Promise.all([
    api("/dashboard"),
    api("/icp"),
    api("/leads"),
    api("/queue"),
    api("/inbox"),
    api("/campaign"),
    api("/providers"),
  ]);
  state.dashboard = dash;
  state.icp = icp.icp;
  state.leads = leads.leads || [];
  state.queue = queue.messages || [];
  state.replies = inbox.replies || [];
  state.campaign = campaign.campaign;
  state.providers = providers.providers || [];
  const cfg = dash.config || {};
  document.getElementById("modePill").textContent = cfg.email_configured ? `Live ${cfg.email_provider || "email"}` : "Sample mode";
  render();
}

function render() {
  if (state.view === "dashboard") renderDashboard();
  if (state.view === "icp") renderIcp();
  if (state.view === "leads") renderLeads();
  if (state.view === "queue") renderQueue();
  if (state.view === "inbox") renderInbox();
  if (state.view === "settings") renderSettings();
}

function renderDashboard() {
  const d = state.dashboard;
  const root = document.getElementById("view-dashboard");
  if (!d) {
    root.innerHTML = `<p class="muted">Loading dashboard…</p>`;
    return;
  }
  const days = weekDays(d.meetings || []);
  root.innerHTML = `
    <div class="dash-grid">
      <div class="glass constellation">
        <div class="legend">
          <span><i class="dot signal"></i>Signal</span>
          <span><i class="dot qualified"></i>Qualified</span>
          <span><i class="dot contacted"></i>Contacted</span>
          <span><i class="dot replied"></i>Replied</span>
          <span><i class="dot booked"></i>Booked</span>
        </div>
        <canvas id="graph" width="980" height="500"></canvas>
      </div>
      <div class="glass booker">
        <div class="booker-head">
          <div>
            <p class="kicker">Auto-meeting booker</p>
            <div class="count">${d.booked_this_week ?? d.meetings_this_week ?? 0}</div>
            <p class="muted">meetings booked this week</p>
          </div>
          ${d.week_full ? `<span class="week-full">WEEK FULL</span>` : ""}
        </div>
        <div class="cal">
          ${days
            .map(
              (day, i) => `
            <div class="cal-col">
              <h3>${day.label}</h3>
              ${
                day.items.length
                  ? day.items
                      .map(
                        (m) => `<div class="slot c${i}">
                          <b>${formatSlot(m.start_at)}</b>
                          <span>${escapeHtml(shortName(m.attendee_name || m.title))}</span>
                        </div>`
                      )
                      .join("")
                  : `<div class="slot empty">Open</div>`
              }
            </div>`
            )
            .join("")}
        </div>
      </div>
    </div>
    <div class="stats">
      ${["signal", "qualified", "contacted", "replied", "booked"]
        .map((s) => {
          const value = s === "booked" ? (d.booked_this_week ?? d.stages?.booked ?? 0) : (d.stages?.[s] || 0);
          return `<div class="glass stat"><b>${value}</b><span>${s}</span></div>`;
        })
        .join("")}
    </div>
  `;
  drawGraph(d.leads || []);
}

function weekDays(meetings) {
  const now = new Date();
  const day = now.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diff));
  return [0, 1, 2, 3, 4].map((i) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    const label = `${["MON", "TUE", "WED", "THU", "FRI"][i]} ${d.getUTCDate()}`;
    const items = meetings.filter((m) => String(m.start_at).slice(0, 10) === key);
    return { label, items };
  });
}

function formatSlot(iso) {
  const d = new Date(iso);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${days[d.getUTCDay()]} ${hh}:${mm}`;
}

function shortName(name) {
  const parts = String(name || "Guest").replace("Briefing with ", "").split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];
}

function drawGraph(leads) {
  const canvas = document.getElementById("graph");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const colors = {
    signal: "#38bdf8",
    qualified: "#22d3ee",
    contacted: "#818cf8",
    replied: "#e879f9",
    booked: "#34d399",
  };
  const stageLabel = {
    signal: "Signal",
    qualified: "Qualified",
    contacted: "Contacted",
    replied: "Replied",
    booked: "Booked",
  };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const featured = pickFeatured(leads);
  const nodes = leads.map((lead, i) => {
    const golden = 2.399963;
    const radius = 46 + (i % 7) * 28 + Math.floor(i / 7) * 18;
    const angle = i * golden;
    return {
      lead,
      featured: featured.has(lead.id),
      ox: w * 0.5 + Math.cos(angle) * radius * 1.55,
      oy: h * 0.52 + Math.sin(angle * 0.92) * radius * 0.92,
      phase: i * 0.7,
    };
  });
  const ambient = Array.from({ length: 28 }, (_, i) => ({
    ox: 36 + ((i * 97) % (w - 72)),
    oy: 28 + ((i * 53) % (h - 56)),
    phase: i * 0.45,
    r: 2 + (i % 3),
  }));

  let t = 0;
  function frame() {
    t += reduceMotion ? 0 : 0.01;
    ctx.clearRect(0, 0, w, h);

    ambient.forEach((n) => {
      const x = n.ox + Math.sin(t + n.phase) * 6;
      const y = n.oy + Math.cos(t * 0.8 + n.phase) * 5;
      ctx.beginPath();
      ctx.fillStyle = "rgba(37, 111, 173, 0.28)";
      ctx.arc(x, y, n.r, 0, Math.PI * 2);
      ctx.fill();
    });

    const placed = nodes.map((n) => ({
      ...n,
      x: clamp(n.ox + Math.sin(t + n.phase) * 8, 28, w - 28),
      y: clamp(n.oy + Math.cos(t * 0.85 + n.phase) * 7, 28, h - 28),
    }));

    ctx.lineWidth = 1;
    for (let i = 0; i < placed.length; i++) {
      const near = placed
        .map((other, j) => ({ j, d: dist2(placed[i], other) }))
        .filter((item) => item.j !== i)
        .sort((a, b) => a.d - b.d)
        .slice(0, 3);
      near.forEach((item) => {
        if (item.j < i) return;
        const other = placed[item.j];
        ctx.strokeStyle = "rgba(37, 111, 173, 0.22)";
        ctx.beginPath();
        ctx.moveTo(placed[i].x, placed[i].y);
        ctx.lineTo(other.x, other.y);
        ctx.stroke();
      });
    }

    placed.forEach((n, i) => {
      const pulse = 1 + Math.sin(t * 2.4 + i) * 0.1;
      const color = colors[n.lead.stage] || "#38bdf8";
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.16;
      ctx.arc(n.x, n.y, (n.featured ? 18 : 11) * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.arc(n.x, n.y, n.featured ? 6.5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (n.featured) {
        const labelW = 138;
        const lx = Math.min(n.x + 12, w - labelW - 8);
        const ly = Math.max(10, n.y - 22);
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.strokeStyle = "rgba(213,220,228,0.9)";
        roundRect(ctx, lx, ly, labelW, 40, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#08192b";
        ctx.font = "600 12px Instrument Sans, sans-serif";
        ctx.fillText(shortName(n.lead.name), lx + 10, ly + 16);
        ctx.fillStyle = "#6183a4";
        ctx.font = "500 11px Instrument Sans, sans-serif";
        ctx.fillText(`${stageLabel[n.lead.stage] || n.lead.stage} · ${(n.lead.title || "").slice(0, 14)}`, lx + 10, ly + 31);
      }
    });
    if (state.view === "dashboard") requestAnimationFrame(frame);
  }
  frame();
}

function pickFeatured(leads) {
  const ranked = [...leads].sort((a, b) => {
    const rank = { booked: 5, replied: 4, qualified: 3, contacted: 2, signal: 1 };
    return (rank[b.stage] || 0) - (rank[a.stage] || 0) || (b.score || 0) - (a.score || 0);
  });
  return new Set(ranked.slice(0, 6).map((l) => l.id));
}

function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderIcp() {
  const icp = state.icp || {};
  const root = document.getElementById("view-icp");
  root.innerHTML = `
    <div class="glass panel">
      <h2>Read a website</h2>
      <p class="muted">The Worker fetches the page and drafts an editable ICP. Without an LLM key it uses a CausQ sample profile.</p>
      <label>Website URL</label>
      <input id="icpUrl" value="${escapeHtml(icp.source_url || "https://causq.com")}" />
      <div class="actions"><button class="btn" id="btnIcp">Generate ICP</button></div>
    </div>
    <div class="glass panel">
      <h2>Editable ICP</h2>
      <label>What we sell</label>
      <textarea id="what">${escapeHtml(icp.what_we_sell || "")}</textarea>
      <div class="row">
        <div><label>Industries</label><textarea id="industries">${escapeHtml((icp.industries || []).join("\n"))}</textarea></div>
        <div><label>Roles / titles</label><textarea id="roles">${escapeHtml((icp.roles || []).join("\n"))}</textarea></div>
      </div>
      <div class="row">
        <div><label>Company size</label><input id="size" value="${escapeHtml(icp.company_size || "")}" /></div>
        <div><label>Regions</label><input id="regions" value="${escapeHtml((icp.regions || []).join(", "))}" /></div>
      </div>
      <label>Pains</label>
      <textarea id="pains">${escapeHtml((icp.pains || []).join("\n"))}</textarea>
      <label>Buying signals</label>
      <textarea id="signals">${escapeHtml((icp.buying_signals || []).join("\n"))}</textarea>
      <label>Value props</label>
      <textarea id="props">${escapeHtml((icp.value_props || []).join("\n"))}</textarea>
      <div class="actions"><button class="btn teal" id="btnSaveIcp">Save ICP</button></div>
    </div>
  `;
  document.getElementById("btnIcp").onclick = async () => {
    try {
      banner("Reading website…");
      await api("/icp/from-website", { method: "POST", body: JSON.stringify({ url: document.getElementById("icpUrl").value }) });
      await refresh();
      banner("ICP updated from the website.");
    } catch (err) {
      banner(err.message, true);
    }
  };
  document.getElementById("btnSaveIcp").onclick = async () => {
    try {
      await api("/icp", {
        method: "PUT",
        body: JSON.stringify({
          source_url: document.getElementById("icpUrl")?.value,
          what_we_sell: document.getElementById("what").value,
          industries: document.getElementById("industries").value,
          roles: document.getElementById("roles").value,
          company_size: document.getElementById("size").value,
          regions: document.getElementById("regions").value,
          pains: document.getElementById("pains").value,
          buying_signals: document.getElementById("signals").value,
          value_props: document.getElementById("props").value,
        }),
      });
      await refresh();
      banner("ICP saved.");
    } catch (err) {
      banner(err.message, true);
    }
  };
}

function renderLeads() {
  const root = document.getElementById("view-leads");
  root.innerHTML = `
    <div class="glass panel">
      <h2>Add a lead</h2>
      <div class="row">
        <div><label>Name</label><input id="ln" /></div>
        <div><label>Email</label><input id="le" /></div>
      </div>
      <div class="row">
        <div><label>Title</label><input id="lt" /></div>
        <div><label>Company</label><input id="lc" /></div>
      </div>
      <div class="row">
        <div><label>Signal</label>
          <select id="ls">
            <option value="follows_us">Follows us</option>
            <option value="competitor_engagement">Engaged with a competitor</option>
            <option value="hiring">Hiring</option>
            <option value="active_in_space">Active in our space</option>
            <option value="job_change">Job change</option>
          </select>
        </div>
        <div><label>Signal detail</label><input id="ld" /></div>
      </div>
      <div class="actions">
        <button class="btn" id="btnAdd">Add lead</button>
        <button class="btn ghost" id="btnScore">Score all leads</button>
        <button class="btn ghost" id="btnDraft">Draft messages</button>
      </div>
    </div>
    <div class="glass panel">
      <h2>CSV import</h2>
      <p class="muted">Columns: name, email, title, company, industry, location, linkedin, signals</p>
      <textarea id="csv" placeholder="name,email,title,company,signals&#10;Ada Lovelace,ada@example.com,CISO,Example Co,hiring|job_change"></textarea>
      <div class="actions"><button class="btn teal" id="btnCsv">Import CSV</button></div>
    </div>
    <div class="glass panel">
      <h2>Providers</h2>
      <p class="muted">${state.providers
        .map((p) => `${p.name}: ${p.ready ? "ready" : "stub, waiting on secret"}`)
        .join(" · ")}</p>
      <table class="table">
        <thead><tr><th>Lead</th><th>Stage</th><th>Score</th><th>Signals</th></tr></thead>
        <tbody>
          ${state.leads
            .map(
              (l) => `<tr>
                <td><b>${escapeHtml(l.name)}</b><div class="muted">${escapeHtml(l.title || "")} · ${escapeHtml(l.company || "")}<br>${escapeHtml(l.email || "")}</div></td>
                <td><span class="stage">${escapeHtml(l.stage)}</span></td>
                <td><div class="score">${l.score ?? "–"}</div><div class="muted">${escapeHtml(l.score_reason || "")}</div></td>
                <td>${(l.signals || []).map((s) => escapeHtml(s.type)).join(", ") || "–"}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
  document.getElementById("btnAdd").onclick = async () => {
    try {
      await api("/leads", {
        method: "POST",
        body: JSON.stringify({
          name: document.getElementById("ln").value,
          email: document.getElementById("le").value,
          title: document.getElementById("lt").value,
          company: document.getElementById("lc").value,
          signals: document.getElementById("ls").value,
          signal_detail: document.getElementById("ld").value,
        }),
      });
      await refresh();
      banner("Lead added.");
    } catch (err) {
      banner(err.message, true);
    }
  };
  document.getElementById("btnCsv").onclick = async () => {
    try {
      const res = await api("/leads/import", { method: "POST", body: JSON.stringify({ csv: document.getElementById("csv").value }) });
      await refresh();
      banner(`Imported ${res.imported} leads.`);
    } catch (err) {
      banner(err.message, true);
    }
  };
  document.getElementById("btnScore").onclick = () => runAction("/score", "Scoring complete.");
  document.getElementById("btnDraft").onclick = () => runAction("/drafts", "Drafts are in the review queue.");
}

function renderQueue() {
  const root = document.getElementById("view-queue");
  if (!state.queue.length) {
    root.innerHTML = `<div class="glass panel"><h2>Review queue</h2><p class="muted">No messages waiting. Score leads, then draft messages.</p></div>`;
    return;
  }
  root.innerHTML = state.queue
    .map(
      (m) => `
      <article class="glass queue-card" data-id="${m.id}">
        <p class="kicker">${escapeHtml(m.channel)} · ${escapeHtml(m.kind)}</p>
        <h3>${escapeHtml(m.lead_name)} · ${escapeHtml(m.company || "")}</h3>
        <p class="muted">${escapeHtml(m.title || "")} · ${escapeHtml(m.email || "no email")}</p>
        ${m.channel === "email" ? `<label>Subject</label><input data-field="subject" value="${escapeHtml(m.subject || "")}" />` : ""}
        <label>Message</label>
        <textarea data-field="body">${escapeHtml(m.body || "")}</textarea>
        <div class="actions">
          ${
            m.channel === "linkedin"
              ? `<button class="btn ghost" data-act="copy">Copy LinkedIn draft</button>
                 <button class="btn" data-act="mark">Mark as sent</button>`
              : `<button class="btn teal" data-act="approve">Approve and send</button>`
          }
          <button class="btn ghost" data-act="save">Save edits</button>
          <button class="btn ghost" data-act="reject">Reject</button>
        </div>
      </article>`
    )
    .join("");
  root.querySelectorAll(".queue-card").forEach((card) => {
    const id = card.dataset.id;
    card.querySelector("[data-act=save]").onclick = () => saveMessage(card, id);
    const approve = card.querySelector("[data-act=approve]");
    if (approve) approve.onclick = () => approveEmail(id);
    const copy = card.querySelector("[data-act=copy]");
    if (copy) {
      copy.onclick = async () => {
        await navigator.clipboard.writeText(card.querySelector("[data-field=body]").value);
        banner("LinkedIn draft copied. Send it yourself, then mark as sent.");
      };
    }
    const mark = card.querySelector("[data-act=mark]");
    if (mark) mark.onclick = () => runAction(`/messages/${id}/mark-sent`, "LinkedIn message marked as sent.");
    card.querySelector("[data-act=reject]").onclick = () => runAction(`/messages/${id}/reject`, "Draft rejected.");
  });
}

async function saveMessage(card, id) {
  const subject = card.querySelector("[data-field=subject]");
  await api(`/messages/${id}`, {
    method: "PATCH",
    body: JSON.stringify({
      subject: subject ? subject.value : undefined,
      body: card.querySelector("[data-field=body]").value,
    }),
  });
  banner("Draft saved.");
}

function renderInbox() {
  const root = document.getElementById("view-inbox");
  root.innerHTML = `
    <div class="glass panel">
      <h2>Log a reply</h2>
      <label>Lead</label>
      <select id="replyLead">${state.leads.map((l) => `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join("")}</select>
      <label>Reply</label>
      <textarea id="replyBody"></textarea>
      <div class="actions"><button class="btn" id="btnReply">Log reply</button></div>
    </div>
    <div class="glass panel">
      <h2>Inbox</h2>
      ${
        state.replies.length
          ? state.replies
              .map(
                (r) => `<article class="queue-card"><b>${escapeHtml(r.lead_name)}</b><p>${escapeHtml(r.body)}</p><p class="muted">${escapeHtml(r.received_at)}</p></article>`
              )
              .join("")
          : `<p class="muted">No replies logged yet.</p>`
      }
    </div>
    <div class="glass panel">
      <h2>Mock a Cal.com booking</h2>
      <p class="muted">Use this locally. Production bookings arrive on the Cal.com webhook.</p>
      <label>Lead</label>
      <select id="bookLead">${state.leads.map((l) => `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join("")}</select>
      <div class="actions"><button class="btn teal" id="btnBook">Mark booked</button></div>
    </div>
  `;
  document.getElementById("btnReply").onclick = async () => {
    const leadId = document.getElementById("replyLead").value;
    if (!leadId) {
      banner("Add a lead before logging a reply.", true);
      return;
    }
    try {
      await api("/replies", {
        method: "POST",
        body: JSON.stringify({ lead_id: leadId, body: document.getElementById("replyBody").value }),
      });
      await refresh();
      banner("Reply logged.");
    } catch (err) {
      banner(err.message, true);
    }
  };
  document.getElementById("btnBook").onclick = async () => {
    const lead = state.leads.find((l) => l.id === document.getElementById("bookLead").value);
    if (!lead) {
      banner("Add a lead before marking a booking.", true);
      return;
    }
    const start = new Date();
    start.setUTCHours(start.getUTCHours() + 26);
    try {
      await api("/demo/cal-booking", {
        method: "POST",
        body: JSON.stringify({
          lead_id: lead.id,
          email: lead.email,
          name: lead.name,
          start_at: start.toISOString(),
          title: `Briefing with ${lead.name}`,
        }),
      });
      await refresh();
      setView("dashboard");
      banner("Mock booking is on the dashboard.");
    } catch (err) {
      banner(err.message, true);
    }
  };
}

function renderSettings() {
  const c = state.campaign || {};
  const cfg = state.dashboard?.config || {};
  const root = document.getElementById("view-settings");
  const providerLine = cfg.email_mocked
    ? `${cfg.email_provider || "zoho_smtp"} (mocked until SMTP_PASSWORD is set)`
    : `${cfg.email_provider || "zoho_smtp"} via ${cfg.smtp_user || "hello@causq.com"} @ ${cfg.smtp_host || "smtp.zoho.in"}:${cfg.smtp_port || 465}`;
  root.innerHTML = `
    <div class="glass panel">
      <h2>Campaign settings</h2>
      <p><b>Email provider:</b> ${escapeHtml(providerLine)}</p>
      <p class="muted">Test sends go to ${escapeHtml(cfg.notify_email || "hello@causq.com")}.</p>
      <div class="actions"><button class="btn teal" id="btnTestMail">Send test email to myself</button></div>
      <label>Name</label>
      <input id="cname" value="${escapeHtml(c.name || "")}" />
      <label>Daily email cap</label>
      <input id="ccap" type="number" value="${c.daily_cap || 40}" />
      <label>Cal.com booking URL</label>
      <input id="cbook" value="${escapeHtml(c.booking_url || "https://cal.com/causq/30min")}" />
      <label><input id="cauto" type="checkbox" ${c.auto_send ? "checked" : ""} /> Full auto send (off by default)</label>
      <p class="muted">Approve-before-send is the default. LinkedIn is always assist-mode. Auto send queues mail and the cron sends a few at a time.</p>
      <div class="actions"><button class="btn" id="btnCamp">Save settings</button></div>
    </div>
  `;
  document.getElementById("btnTestMail").onclick = async () => {
    try {
      const res = await api("/settings/test-email", { method: "POST", body: "{}" });
      if (!res.ok) throw new Error(res.error || "test send failed");
      banner(res.mocked ? `Test email mocked to ${res.to}. Set SMTP_PASSWORD to send for real.` : `Test email sent to ${res.to}.`);
    } catch (err) {
      banner(err.message, true);
    }
  };
  document.getElementById("btnCamp").onclick = async () => {
    try {
      await api("/campaign", {
        method: "PUT",
        body: JSON.stringify({
          name: document.getElementById("cname").value,
          daily_cap: Number(document.getElementById("ccap").value),
          booking_url: document.getElementById("cbook").value,
          auto_send: document.getElementById("cauto").checked,
        }),
      });
      await refresh();
      banner("Campaign settings saved.");
    } catch (err) {
      banner(err.message, true);
    }
  };
}

async function approveEmail(id) {
  try {
    const res = await api(`/messages/${id}/approve`, { method: "POST", body: "{}" });
    await refresh();
    if (!res.ok) throw new Error(res.error || "send failed");
    banner(res.mocked ? "Send mocked. SMTP_PASSWORD is not set." : "Email sent.");
  } catch (err) {
    banner(err.message, true);
  }
}

async function runAction(path, okText) {
  try {
    await api(path, { method: "POST", body: "{}" });
    await refresh();
    banner(okText);
  } catch (err) {
    banner(err.message, true);
  }
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

document.getElementById("nav").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-view]");
  if (btn) setView(btn.dataset.view);
});
document.getElementById("btnSeed").onclick = async () => {
  try {
    await api("/seed", { method: "POST", body: "{}" });
    await refresh();
    banner("Sample workspace is ready.");
  } catch (err) {
    banner(err.message, true);
  }
};
document.getElementById("btnFlow").onclick = async () => {
  try {
    banner("Running website to ICP to scoring to draft to mocked send to booking…");
    await api("/demo/run-flow", { method: "POST", body: "{}" });
    await refresh();
    setView("dashboard");
    banner("Demo flow finished. Check the review queue and the week calendar.");
  } catch (err) {
    banner(err.message, true);
  }
};

(async function boot() {
  try {
    await api("/bootstrap");
    await refresh();
  } catch (err) {
    showBootError(err);
  }
})();
