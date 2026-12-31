import { nowIso, uid } from "./util.js";

export const DEFAULT_WORKSPACE = "ws_causq";

export async function ensureWorkspace(db, workspaceId, env) {
  const existing = await db.prepare("SELECT id FROM workspaces WHERE id = ?").bind(workspaceId).first();
  if (existing) return existing;
  const ts = nowIso();
  await db
    .prepare("INSERT INTO workspaces (id, name, website_url, created_at) VALUES (?, ?, ?, ?)")
    .bind(workspaceId, "CausQ", "https://causq.com", ts)
    .run();
  await db
    .prepare(
      "INSERT INTO campaigns (id, workspace_id, name, auto_send, daily_cap, booking_url, status, created_at) VALUES (?, ?, ?, 0, ?, ?, 'active', ?)"
    )
    .bind(
      "cmp_default",
      workspaceId,
      "CausQ outbound",
      Number(env.DAILY_SEND_CAP || 40),
      env.CAL_BOOKING_URL || "https://cal.com/causq/30min",
      ts
    )
    .run();
  return { id: workspaceId };
}

export async function wipeWorkspaceData(db, workspaceId) {
  const tables = ["signals", "messages", "replies", "meetings", "send_log", "suppressions", "leads", "companies", "icps"];
  for (const table of tables) {
    await db.prepare(`DELETE FROM ${table} WHERE workspace_id = ?`).bind(workspaceId).run();
  }
}

export async function seedSampleData(db, workspaceId, env, { force = false } = {}) {
  await ensureWorkspace(db, workspaceId, env);
  const count = await db.prepare("SELECT COUNT(*) AS n FROM leads WHERE workspace_id = ?").bind(workspaceId).first();
  if (count && count.n > 0 && !force) return { seeded: false };
  if (force) await wipeWorkspaceData(db, workspaceId);

  const ts = nowIso();
  const icpId = "icp_sample";
  await db
    .prepare(
      `INSERT INTO icps (id, workspace_id, source_url, what_we_sell, industries, company_size, roles, regions, pains, buying_signals, value_props, raw_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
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
        "Harvest-now decrypt-later exposure",
      ]),
      JSON.stringify(["Hiring for platform or security roles", "Job change into a CIO or CISO seat", "Engaged with a peer consultancy"]),
      JSON.stringify(["Engineer-led, vendor-agnostic", "Built to hand over", "One system, not three programs"]),
      "{}",
      ts
    )
    .run();

  const leads = sampleLeads();
  for (const lead of leads) {
    const companyId = uid("co");
    await db
      .prepare(
        "INSERT INTO companies (id, workspace_id, name, domain, industry, size, location, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .bind(companyId, workspaceId, lead.company, lead.domain, lead.industry, lead.size, lead.location, ts)
      .run();
    await db
      .prepare(
        `INSERT INTO leads (id, workspace_id, company_id, campaign_id, name, email, title, linkedin_url, location, stage, score, score_reason, unsubscribed, unsubscribe_token, source, notes, created_at, updated_at)
         VALUES (?, ?, ?, 'cmp_default', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'sample', ?, ?, ?)`
      )
      .bind(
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
      )
      .run();
    for (const signal of lead.signals) {
      await db
        .prepare("INSERT INTO signals (id, workspace_id, lead_id, type, detail, observed_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(uid("sig"), workspaceId, lead.id, signal.type, signal.detail, ts)
        .run();
    }
    if (lead.draft) {
      await db
        .prepare(
          `INSERT INTO messages (id, workspace_id, lead_id, campaign_id, channel, kind, subject, body, status, created_at)
           VALUES (?, ?, ?, 'cmp_default', ?, ?, ?, ?, 'pending_review', ?)`
        )
        .bind(uid("msg"), workspaceId, lead.id, lead.draft.channel, lead.draft.kind, lead.draft.subject, lead.draft.body, ts)
        .run();
    }
  }

  const week = mondayOfThisWeek();
  const meetings = [
    { lead_id: "ld_nina", name: "Nina S.", email: "nina.shah@northbridge.example", day: 0, hour: 9, min: 30 },
    { lead_id: "ld_omar", name: "Omar J.", email: "omar.j@helixbank.example", day: 0, hour: 15, min: 0 },
    { lead_id: "ld_sarah", name: "Sarah K.", email: "sarah.k@voltgrid.example", day: 1, hour: 10, min: 30 },
    { lead_id: "ld_hugo", name: "Hugo T.", email: "hugo.t@lumenrail.example", day: 2, hour: 14, min: 0 },
  ];
  for (const m of meetings) {
    const start = new Date(week);
    start.setUTCDate(week.getUTCDate() + m.day);
    start.setUTCHours(m.hour, m.min, 0, 0);
    const end = new Date(start.getTime() + 30 * 60000);
    await db
      .prepare(
        `INSERT INTO meetings (id, workspace_id, lead_id, cal_uid, title, start_at, end_at, attendee_email, attendee_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(uid("mtg"), workspaceId, m.lead_id, uid("cal"), `Briefing with ${m.name}`, start.toISOString(), end.toISOString(), m.email, m.name, ts)
      .run();
  }

  await db
    .prepare("INSERT INTO replies (id, workspace_id, lead_id, channel, body, received_at) VALUES (?, ?, ?, 'email', ?, ?)")
    .bind(uid("rpl"), workspaceId, "ld_sarah", "Thanks, Thursday afternoon works if you still have a slot.", ts)
    .run();

  return { seeded: true, leads: leads.length };
}

function mondayOfThisWeek() {
  const d = new Date();
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff));
  return monday;
}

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
        { type: "follows_us", detail: "Follows CausQ on LinkedIn" },
      ],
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
      signals: [{ type: "active_in_space", detail: "Posted about SASE rollout" }],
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
      signals: [{ type: "job_change", detail: "Joined as VP Infrastructure" }],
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
      signals: [{ type: "hiring", detail: "Hiring network automation engineers" }],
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
        body: "Hi Maya,\n\nI work with CausQ. We help technology leaders take AI programs out of the pilot and onto a network that can carry them.\n\nIf a 30-minute briefing would help, you can pick a time here: https://cal.com/causq/30min\n\nCausQ",
      },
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
        body: "Hi Leo, I work with CausQ on quantum-era security for payments networks. If crypto-agility is on the 2026 list, glad to compare notes.",
      },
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
      signals: [{ type: "active_in_space", detail: "Speaking on network automation" }],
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
      signals: [{ type: "hiring", detail: "Hiring zero trust engineers" }],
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
      signals: [{ type: "active_in_space", detail: "Active in health-tech infrastructure" }],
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
      signals: [{ type: "follows_us", detail: "Follows CausQ" }],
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
    extraLead("ld_noah", "Noah Berg", "noah.b@fjord.example", "CTO", "Fjord Cloud", "Technology", "signal", 67, "hiring", "Hiring SRE leadership"),
  ];
}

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
    signals: [{ type: signalType, detail }],
  };
}
