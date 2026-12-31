const PRIVATE_HOSTS = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.0\.0\.0|\[::1\])/i;

export async function fetchWebsiteText(urlString) {
  const url = normalizeUrl(urlString);
  assertPublicHttpUrl(url);

  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent": "CausQProspecting/1.0 (+https://causq.com)",
      Accept: "text/html,application/xhtml+xml",
    },
    redirect: "follow",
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
    text: htmlToText(html).slice(0, 12000),
  };
}

export function normalizeUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("website URL is required");
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return new URL(withScheme);
}

export function assertPublicHttpUrl(url) {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("only http and https URLs are allowed");
  }
  if (PRIVATE_HOSTS.test(url.hostname) || url.hostname.endsWith(".local")) {
    throw new Error("private or local URLs are not allowed");
  }
}

function extractTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1]).trim() : "";
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function decodeEntities(s) {
  return String(s)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function sampleIcpFromSite(site) {
  const text = `${site.title || ""} ${site.text || ""}`.toLowerCase();
  const quantum = /quantum|pqc|post-quantum/.test(text);
  const network = /network|sase|zero trust|cisco|juniper/.test(text);
  const ai = /\bai\b|artificial intelligence|llm/.test(text);
  return {
    what_we_sell:
      "Senior engineering services for AI-native operations, network modernization, and quantum-era security.",
    industries: ["Financial services", "Telecom", "Critical infrastructure", "Technology"],
    company_size: "500 to 20,000 employees",
    roles: [
      "CIO",
      "CISO",
      "CTO",
      "VP Infrastructure",
      "Head of Network",
      "Head of Security Architecture",
    ],
    regions: ["Global"],
    pains: [
      ai ? "AI programs stuck in pilots" : "Need a senior delivery partner",
      network ? "Legacy network slowing cloud and AI workloads" : "Fragmented infrastructure programs",
      quantum ? "Harvest-now decrypt-later exposure" : "Security architecture not ready for the next decade",
    ],
    buying_signals: [
      "Hiring for network, security, or AI platform roles",
      "Public cloud or SASE transformation",
      "Job change into a technology leadership seat",
      "Engaged with CausQ or a peer consultancy",
    ],
    value_props: [
      "Engineer-led, vendor-agnostic delivery",
      "One integrated program across AI, network, and security",
      "Documented handover the customer owns",
    ],
  };
}
