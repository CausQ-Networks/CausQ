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
  status: null,
  loading: true,
  leadStage: "",
};

const titles = {
  dashboard: ["Auto-meeting booker", "This week’s pipeline"],
  icp: ["Ideal customer", "ICP from the website"],
  leads: ["Lead sourcing", "People, companies, signals"],
  queue: ["Approve before send", "Review queue"],
  inbox: ["Replies", "Unified inbox"],
  settings: ["Campaign", "Send mode, caps, and health"],
};

const ICONS = {
  check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>',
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

function toast(text, isError) {
  const stack = document.getElementById("toastStack");
  const el = document.createElement("div");
  el.className = `toast${isError ? " error" : ""}`;
  el.setAttribute("role", isError ? "alert" : "status");
  el.textContent = text || "";
  stack.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function banner(text, isError) {
  const el = document.getElementById("banner");
  if (!text) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  if (isError) {
    el.hidden = false;
    el.textContent = text;
    return;
  }
  el.hidden = true;
  toast(text, false);
}

function showBootError(err) {
  const el = document.getElementById("banner");
  el.hidden = false;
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
  state.status = providers.status || { llm: dash.config?.llm_status, email: dash.config, cal_webhook: { configured: dash.config?.cal_webhook } };
  state.loading = false;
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

function skeleton(root) {
  root.innerHTML = `
    <div class="card"><div class="skel" style="height:220px"></div></div>
    <div class="kpis" style="margin-top:16px">${[1, 2, 3, 4, 5].map(() => `<div class="card"><div class="skel"></div></div>`).join("")}</div>
  `;
}

function sparkline(values) {
  const w = 160;
  const h = 36;
  const series = values.length ? values : [0, 0];
  const max = Math.max(1, ...series);
  const pts = series.map((v, i) => {
    const x = (i / Math.max(1, series.length - 1)) * w;
    const y = h - 3 - (v / max) * (h - 8);
    return [x, y];
  });
  const line = pts.map((p) => p.join(",")).join(" ");
  const area = `0,${h} ${line} ${w},${h}`;
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="${area}" fill="rgba(250,101,30,.16)"></polygon><polyline fill="none" stroke="#fa651e" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${line}"></polyline></svg>`;
}

function weekTrend(items, stamp) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push(items.filter((item) => String(stamp(item) || "").slice(0, 10) === key).length);
  }
  return days;
}

function filterLeadsByStage(stage) {
  state.leadStage = stage || "";
  setView("leads");
}

function onboarding() {
  const icpDone = Boolean(state.icp && (state.icp.what_we_sell || state.icp.source_url));
  const leadsDone = state.leads.length > 0;
  const reviewDone = leadsDone && state.queue.length === 0 && ((state.dashboard?.stages?.contacted || 0) + (state.dashboard?.stages?.replied || 0) + (state.dashboard?.booked_this_week || 0) > 0);
  const steps = [
    [icpDone, "Set ICP", "Read the website and save who you sell to."],
    [leadsDone, "Add leads", "Import a CSV or add people by hand."],
    [reviewDone, "Review and send", "Approve drafts, then watch the week fill."],
  ];
  return `<div class="checklist">${steps.map((s, i) => `
    <article class="card check${s[0] ? " done" : ""}">
      <i>${s[0] ? ICONS.check : String(i + 1).padStart(2, "0")}</i>
      <div><b>${s[1]}</b><span>${s[2]}</span></div>
    </article>`).join("")}</div>`;
}

function renderDashboard() {
  const d = state.dashboard;
  const root = document.getElementById("view-dashboard");
  if (state.loading || !d) {
    skeleton(root);
    return;
  }
  const days = weekDays(d.meetings || []);
  const stages = d.stages || {};
  const contactedPool = (stages.contacted || 0) + (stages.replied || 0) + (d.leads || []).filter((l) => l.stage === "booked").length;
  const replyRate = contactedPool ? Math.round(((stages.replied || 0) / contactedPool) * 100) : 0;
  const sentToday = d.emails_sent_today ?? 0;
  const cap = d.daily_cap ?? d.campaign?.daily_cap ?? 40;
  root.innerHTML = `
    ${onboarding()}
    <section class="hero">
      <div class="hero-head">
        <div>
          <p class="kicker">Live pipeline</p>
          <h2>Signal to booked</h2>
        </div>
        <p class="muted">Click a stage to filter leads.</p>
      </div>
      <div class="pipe-host" id="pipeHost"></div>
    </section>
    <div class="kpis">
      <article class="card kpi"><b>${replyRate}%</b><span>Reply rate</span>${sparkline(weekTrend((d.leads || []).filter((l) => l.stage === "replied"), (l) => l.updated_at || l.created_at))}</article>
      <article class="card kpi"><b>${d.booked_this_week ?? d.meetings_this_week ?? 0}</b><span>Meetings this week</span>${sparkline(weekTrend(d.meetings || [], (m) => m.start_at))}</article>
      <article class="card kpi"><b>${d.queue_count ?? state.queue.length}</b><span>Drafts awaiting review</span>${sparkline(weekTrend(state.queue, (m) => m.created_at))}</article>
      <article class="card kpi"><b>${sentToday}<small> / ${cap}</small></b><span>Emails sent today vs cap</span>${sparkline([Math.max(0, sentToday - 3), Math.max(0, sentToday - 2), Math.max(0, sentToday - 1), sentToday, sentToday, sentToday, sentToday])}</article>
    </div>
    <div class="dash-grid">
      <div class="card constellation" id="fallbackHost" hidden>
        <canvas id="graph" width="980" height="420"></canvas>
      </div>
      <div class="card booker">
        <div class="booker-head">
          <div>
            <p class="kicker">Auto-meeting booker</p>
            <div class="count">${d.booked_this_week ?? d.meetings_this_week ?? 0}</div>
            <p class="muted">meetings booked this week</p>
          </div>
          ${d.week_full ? `<span class="week-full">WEEK FULL</span>` : ""}
        </div>
        <div class="cal">
          ${days.map((day) => `
            <div class="cal-col">
              <h3>${day.label}</h3>
              ${day.items.length
                ? day.items.map((m) => `<div class="slot"><b>${formatSlot(m.start_at)}</b><span>${escapeHtml(shortName(m.attendee_name || m.title))}</span></div>`).join("")
                : `<div class="slot empty">Open</div>`}
            </div>`).join("")}
        </div>
      </div>
    </div>
  `;
  mountVisual(d);
}

async function mountVisual(d) {
  const host = document.getElementById("pipeHost");
  const fallback = document.getElementById("fallbackHost");
  try {
    const mod = await import("./pipeline3d.js?v=20261231j");
    const ok = await mod.mountPipeline(host, {
      leads: d.leads || [],
      stages: d.stages || {},
      bookedThisWeek: d.booked_this_week,
      onStageClick: filterLeadsByStage,
    });
    if (!ok) throw new Error("webgl unavailable");
  } catch (err) {
    console.warn("3D pipeline unavailable, using 2D fallback", err && err.message ? err.message : err);
    if (host) host.innerHTML = "";
    if (fallback) fallback.hidden = false;
    drawGraph(d.leads || []);
  }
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
  const colors = { signal: "#ffb089", qualified: "#fa651e", contacted: "#fb5e47", replied: "#ffc59e", booked: "#2f9e6b" };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const nodes = leads.map((lead, i) => {
    const golden = 2.399963;
    const radius = 46 + (i % 7) * 28 + Math.floor(i / 7) * 18;
    const angle = i * golden;
    return {
      lead,
      ox: w * 0.5 + Math.cos(angle) * radius * 1.55,
      oy: h * 0.52 + Math.sin(angle * 0.92) * radius * 0.92,
      phase: i * 0.7,
    };
  });
  let t = 0;
  function frame() {
    t += reduceMotion ? 0 : 0.01;
    ctx.clearRect(0, 0, w, h);
    nodes.forEach((n) => {
      const x = n.ox + Math.sin(t + n.phase) * 8;
      const y = n.oy + Math.cos(t * 0.85 + n.phase) * 7;
      ctx.beginPath();
      ctx.fillStyle = colors[n.lead.stage] || "#fa651e";
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    });
    if (state.view === "dashboard" && !reduceMotion) requestAnimationFrame(frame);
  }
  frame();
}

function renderIcp() {
  const icp = state.icp || {};
  const root = document.getElementById("view-icp");
  root.innerHTML = `
    <div class="card panel">
      <h2>Read a website</h2>
      <p class="muted">The Worker fetches the page and drafts an editable ICP. Without an LLM key it uses a CausQ sample profile.</p>
      <label>Website URL</label>
      <input id="icpUrl" value="${escapeHtml(icp.source_url || "https://causq.com")}" />
      <div class="actions"><button class="btn" id="btnIcp">Generate ICP</button></div>
    </div>
    <div class="card panel">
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
      <div class="actions"><button class="btn coral" id="btnSaveIcp">Save ICP</button></div>
    </div>
  `;
  document.getElementById("btnIcp").onclick = async () => {
    try {
      toast("Reading website…");
      await api("/icp/from-website", { method: "POST", body: JSON.stringify({ url: document.getElementById("icpUrl").value }) });
      await refresh();
      toast("ICP updated from the website.");
    } catch (err) {
      toast(err.message, true);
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
      toast("ICP saved.");
    } catch (err) {
      toast(err.message, true);
    }
  };
}

function renderLeads() {
  const root = document.getElementById("view-leads");
  const visibleLeads = state.leadStage ? state.leads.filter((l) => l.stage === state.leadStage) : state.leads;
  root.innerHTML = `
    <div class="card panel">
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
    <div class="card panel">
      <h2>CSV import</h2>
      <p class="muted">Columns: name, email, title, company, industry, location, linkedin, signals</p>
      <textarea id="csv" placeholder="name,email,title,company,signals&#10;Ada Lovelace,ada@example.com,CISO,Example Co,hiring|job_change"></textarea>
      <div class="actions"><button class="btn coral" id="btnCsv">Import CSV</button></div>
    </div>
    <div class="card panel">
      <h2>Providers</h2>
      <p class="muted">${state.providers.map((p) => `${p.name}: ${p.ready ? "ready" : "stub, waiting on secret"}`).join(" · ")}</p>
      ${state.leadStage ? `<p class="filter-chip">Showing ${escapeHtml(state.leadStage)} leads. <button class="btn ghost small" id="btnClearStage" type="button">Clear filter</button></p>` : ""}
      ${visibleLeads.length ? `
      <table class="table">
        <thead><tr><th>Lead</th><th>Stage</th><th>Score</th><th>Signals</th></tr></thead>
        <tbody>
          ${visibleLeads.map((l) => `<tr>
            <td><b>${escapeHtml(l.name)}</b><div class="muted">${escapeHtml(l.title || "")} · ${escapeHtml(l.company || "")}<br>${escapeHtml(l.email || "")}</div></td>
            <td><span class="stage">${escapeHtml(l.stage)}</span></td>
            <td><div class="score">${l.score ?? "n/a"}</div><div class="muted">${escapeHtml(l.score_reason || "")}</div></td>
            <td>${(l.signals || []).map((s) => `<span class="chip">${escapeHtml(s.type)}</span>`).join("") || "n/a"}</td>
          </tr>`).join("")}
        </tbody>
      </table>` : `<div class="empty">${state.leadStage ? "No leads in this stage." : "No leads yet. Add one above or import a CSV."}</div>`}
  `;
  const clearBtn = document.getElementById("btnClearStage");
  if (clearBtn) clearBtn.onclick = () => {
    state.leadStage = "";
    renderLeads();
  };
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
      toast("Lead added.");
    } catch (err) {
      toast(err.message, true);
    }
  };
  document.getElementById("btnCsv").onclick = async () => {
    try {
      const res = await api("/leads/import", { method: "POST", body: JSON.stringify({ csv: document.getElementById("csv").value }) });
      await refresh();
      toast(`Imported ${res.imported} leads.`);
    } catch (err) {
      toast(err.message, true);
    }
  };
  document.getElementById("btnScore").onclick = () => runAction("/score", "Scoring complete.");
  document.getElementById("btnDraft").onclick = () => runAction("/drafts", "Drafts are in the review queue.");
}

function renderQueue() {
  const root = document.getElementById("view-queue");
  if (!state.queue.length) {
    root.innerHTML = `<div class="card empty"><h2>Review queue</h2><p>No messages waiting. Score leads, then draft messages.</p></div>`;
    return;
  }
  root.innerHTML = state.queue.map((m) => `
    <article class="card queue-card" data-id="${m.id}">
      <div class="queue-head">
        <div>
          <p class="kicker">${escapeHtml(m.channel)} · ${escapeHtml(m.kind)}</p>
          <h3>${escapeHtml(m.lead_name)} · ${escapeHtml(m.company || "")}</h3>
          <p class="muted">${escapeHtml(m.title || "")} · ${escapeHtml(m.email || "no email")}</p>
        </div>
        <span class="score">${m.score ?? "n/a"}</span>
      </div>
      <div class="chips">${(m.signals || []).map((s) => `<span class="chip">${escapeHtml(s.type)}</span>`).join("")}</div>
      ${m.channel === "email" ? `<label>Subject</label><input data-field="subject" value="${escapeHtml(m.subject || "")}" />` : ""}
      <label>Message</label>
      <textarea data-field="body">${escapeHtml(m.body || "")}</textarea>
      <div class="actions">
        ${m.channel === "linkedin"
          ? `<button class="btn ghost" data-act="copy">Copy LinkedIn draft</button>
             <button class="btn" data-act="mark">Mark as sent</button>`
          : `<button class="btn coral" data-act="approve">Approve and send</button>`}
        <button class="btn ghost" data-act="save">Save edits</button>
        <button class="btn ghost" data-act="reject">Skip</button>
      </div>
    </article>`).join("");
  root.querySelectorAll(".queue-card").forEach((card) => {
    const id = card.dataset.id;
    card.querySelector("[data-act=save]").onclick = () => saveMessage(card, id);
    const approve = card.querySelector("[data-act=approve]");
    if (approve) approve.onclick = () => approveEmail(id);
    const copy = card.querySelector("[data-act=copy]");
    if (copy) {
      copy.onclick = async () => {
        await navigator.clipboard.writeText(card.querySelector("[data-field=body]").value);
        toast("LinkedIn draft copied. Send it yourself, then mark as sent.");
      };
    }
    const mark = card.querySelector("[data-act=mark]");
    if (mark) mark.onclick = () => runAction(`/messages/${id}/mark-sent`, "LinkedIn message marked as sent.");
    card.querySelector("[data-act=reject]").onclick = () => runAction(`/messages/${id}/reject`, "Draft skipped.");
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
  toast("Draft saved.");
}

function renderInbox() {
  const root = document.getElementById("view-inbox");
  root.innerHTML = `
    <div class="card panel">
      <h2>Log a reply</h2>
      <label>Lead</label>
      <select id="replyLead">${state.leads.map((l) => `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join("")}</select>
      <label>Reply</label>
      <textarea id="replyBody"></textarea>
      <div class="actions"><button class="btn" id="btnReply">Log reply</button></div>
    </div>
    <div class="card panel">
      <h2>Inbox</h2>
      ${state.replies.length
        ? state.replies.map((r) => `<article class="queue-card"><b>${escapeHtml(r.lead_name)}</b><p>${escapeHtml(r.body)}</p><p class="muted">${escapeHtml(r.received_at)}</p></article>`).join("")
        : `<p class="muted">No replies logged yet.</p>`}
    </div>
    <div class="card panel">
      <h2>Mock a Cal.com booking</h2>
      <p class="muted">Use this locally. Production bookings arrive on the Cal.com webhook.</p>
      <label>Lead</label>
      <select id="bookLead">${state.leads.map((l) => `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join("")}</select>
      <div class="actions"><button class="btn coral" id="btnBook">Mark booked</button></div>
    </div>
  `;
  document.getElementById("btnReply").onclick = async () => {
    const leadId = document.getElementById("replyLead").value;
    if (!leadId) {
      toast("Add a lead before logging a reply.", true);
      return;
    }
    try {
      await api("/replies", {
        method: "POST",
        body: JSON.stringify({ lead_id: leadId, body: document.getElementById("replyBody").value }),
      });
      await refresh();
      toast("Reply logged.");
    } catch (err) {
      toast(err.message, true);
    }
  };
  document.getElementById("btnBook").onclick = async () => {
    const lead = state.leads.find((l) => l.id === document.getElementById("bookLead").value);
    if (!lead) {
      toast("Add a lead before marking a booking.", true);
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
      toast("Mock booking is on the dashboard.");
    } catch (err) {
      toast(err.message, true);
    }
  };
}

function llmCopy(status) {
  const s = status || {};
  if (s.state === "quota") return { cls: "warn", title: "AI credits exhausted. Add OpenAI credits.", detail: s.message };
  if (s.state === "rate_limit") return { cls: "warn", title: "AI rate limited", detail: s.message };
  if (s.state === "missing") return { cls: "warn", title: "LLM key missing", detail: s.message || "Sample scoring is on." };
  if (s.state === "error") return { cls: "warn", title: "LLM error", detail: s.message };
  return { cls: "ok", title: "LLM ready", detail: s.message || "Key is set." };
}

function renderSettings() {
  const c = state.campaign || {};
  const cfg = state.dashboard?.config || {};
  const status = state.status || {};
  const llm = llmCopy(status.llm || cfg.llm_status);
  const emailOk = Boolean(cfg.email_configured);
  const calOk = Boolean(cfg.cal_webhook);
  const root = document.getElementById("view-settings");
  const providerLine = cfg.email_mocked
    ? `${cfg.email_provider || "zoho_smtp"} (mocked until SMTP_PASSWORD is set)`
    : `${cfg.email_provider || "zoho_smtp"} via ${cfg.smtp_user || "hello@causq.com"} @ ${cfg.smtp_host || "smtp.zoho.in"}:${cfg.smtp_port || 465}`;
  root.innerHTML = `
    <div class="status-grid">
      <article class="card status-card ${llm.cls}"><b>${escapeHtml(llm.title)}</b><p class="muted">${escapeHtml(llm.detail || "")}</p></article>
      <article class="card status-card ${emailOk ? "ok" : "warn"}"><b>${emailOk ? "Email live" : "Email mocked"}</b><p class="muted">${escapeHtml(providerLine)}</p></article>
      <article class="card status-card ${calOk ? "ok" : "warn"}"><b>${calOk ? "Cal.com webhook ready" : "Cal.com webhook secret missing"}</b><p class="muted">${escapeHtml(cfg.booking_url || "https://cal.com/causq/30min")}</p></article>
    </div>
    <div class="card panel" style="margin-top:16px">
      <h2>Campaign settings</h2>
      <p><b>Email provider:</b> ${escapeHtml(providerLine)}</p>
      <p class="muted">Test sends go to ${escapeHtml(cfg.notify_email || "hello@causq.com")}.</p>
      <div class="actions"><button class="btn coral" id="btnTestMail">Send test email to myself</button></div>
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
      toast(res.mocked ? `Test email mocked to ${res.to}. Set SMTP_PASSWORD to send for real.` : `Test email sent to ${res.to}.`);
    } catch (err) {
      toast(err.message, true);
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
      toast("Campaign settings saved.");
    } catch (err) {
      toast(err.message, true);
    }
  };
}

async function approveEmail(id) {
  try {
    const res = await api(`/messages/${id}/approve`, { method: "POST", body: "{}" });
    await refresh();
    if (!res.ok) throw new Error(res.error || "send failed");
    toast(res.mocked ? "Send mocked. SMTP_PASSWORD is not set." : "Email sent.");
  } catch (err) {
    toast(err.message, true);
  }
}

async function runAction(path, okText) {
  try {
    await api(path, { method: "POST", body: "{}" });
    await refresh();
    toast(okText);
  } catch (err) {
    toast(err.message, true);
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
    toast("Sample workspace is ready.");
  } catch (err) {
    toast(err.message, true);
  }
};
document.getElementById("btnFlow").onclick = async () => {
  try {
    toast("Running website to ICP to scoring to draft to mocked send to booking…");
    await api("/demo/run-flow", { method: "POST", body: "{}" });
    await refresh();
    setView("dashboard");
    toast("Demo flow finished. Check the review queue and the week calendar.");
  } catch (err) {
    toast(err.message, true);
  }
};

skeleton(document.getElementById("view-dashboard"));

(async function boot() {
  try {
    await api("/bootstrap");
    await refresh();
  } catch (err) {
    state.loading = false;
    showBootError(err);
  }
})();
