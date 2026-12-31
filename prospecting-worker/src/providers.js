import { clean, validEmail } from "./util.js";

export const SIGNAL_TYPES = [
  "follows_us",
  "competitor_engagement",
  "hiring",
  "active_in_space",
  "job_change",
];

export function listProviders(env) {
  return [
    { id: "csv", name: "CSV import", ready: true, kind: "source" },
    { id: "manual", name: "Manual add", ready: true, kind: "source" },
    {
      id: "apollo",
      name: "Apollo",
      ready: Boolean(env.APOLLO_API_KEY),
      kind: "enrichment",
      stub: !env.APOLLO_API_KEY,
    },
    {
      id: "crustdata",
      name: "Crustdata",
      ready: Boolean(env.CRUSTDATA_API_KEY),
      kind: "enrichment",
      stub: !env.CRUSTDATA_API_KEY,
    },
  ];
}

export function parseCsv(text) {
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

export function normalizeLeadInput(row) {
  const name = clean(row.name || row.full_name || `${row.first_name || ""} ${row.last_name || ""}`);
  const email = clean(row.email || row.work_email).toLowerCase();
  const signals = [];
  const rawSignals = row.signals || row.signal || "";
  String(rawSignals)
    .split(/[|,;]/)
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, "_"))
    .filter(Boolean)
    .forEach((type) => signals.push({ type, detail: row.signal_detail || "" }));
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
    source: row.source || "csv",
  };
}

export async function enrichLead(env, lead, providerId) {
  if (providerId === "apollo") return enrichApollo(env, lead);
  if (providerId === "crustdata") return enrichCrustdata(env, lead);
  return { ...lead, enrichment: { provider: providerId || "none", skipped: true } };
}

async function enrichApollo(env, lead) {
  if (!env.APOLLO_API_KEY) {
    return {
      ...lead,
      enrichment: {
        provider: "apollo",
        stub: true,
        message: "APOLLO_API_KEY is not set. CSV and manual add still work.",
      },
    };
  }
  const res = await fetch("https://api.apollo.io/api/v1/people/match", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": env.APOLLO_API_KEY,
    },
    body: JSON.stringify({
      name: lead.name,
      organization_name: lead.company,
      domain: lead.domain,
      linkedin_url: lead.linkedin_url,
    }),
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
    enrichment: { provider: "apollo", stub: false },
  };
}

async function enrichCrustdata(env, lead) {
  if (!env.CRUSTDATA_API_KEY) {
    return {
      ...lead,
      enrichment: {
        provider: "crustdata",
        stub: true,
        message: "CRUSTDATA_API_KEY is not set. CSV and manual add still work.",
      },
    };
  }
  const params = new URLSearchParams();
  if (lead.linkedin_url) params.set("linkedin_profile_url", lead.linkedin_url);
  else if (lead.email) params.set("business_email", lead.email);
  const res = await fetch(`https://api.crustdata.com/screener/person/enrich?${params}`, {
    headers: { Authorization: `Token ${env.CRUSTDATA_API_KEY}` },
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
    enrichment: { provider: "crustdata", stub: false },
  };
}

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
