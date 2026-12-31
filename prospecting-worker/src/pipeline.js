import { completeJson } from "./llm.js";
import { asList, firstName } from "./util.js";

const SIGNAL_WEIGHT = {
  follows_us: 12,
  competitor_engagement: 16,
  hiring: 14,
  active_in_space: 10,
  job_change: 18,
};

export function heuristicScore(lead, icp, signals) {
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

export async function scoreLead(env, lead, icp, signals) {
  const fallback = heuristicScore(lead, icp, signals);
  const result = await completeJson(env, {
    system:
      "You score B2B prospects for CausQ. Return JSON {\"score\": number 1-99, \"reason\": \"short sentence\"}. Be strict. Prefer high-intent signals.",
    user: JSON.stringify({ icp, lead, signals }),
    fallback,
  });
  const score = Math.max(1, Math.min(99, Number(result.data.score) || fallback.score));
  const reason = String(result.data.reason || fallback.reason).slice(0, 280);
  return { score, reason, mocked: result.mocked };
}

export async function draftMessages(env, { lead, icp, campaign, kind, bookingUrl }) {
  const fallback = templateDraft({ lead, icp, kind, bookingUrl });
  const result = await completeJson(env, {
    system:
      "Write concise outbound for CausQ, an engineer-led consultancy. No em dashes. No hype. Return JSON {\"email_subject\":\"...\",\"email_body\":\"...\",\"linkedin_body\":\"...\"}. Keep email under 120 words. Include the booking URL in the email body.",
    user: JSON.stringify({
      kind,
      lead,
      icp,
      bookingUrl,
      campaign: campaign?.name,
    }),
    fallback,
  });
  return {
    email_subject: String(result.data.email_subject || fallback.email_subject).slice(0, 140),
    email_body: String(result.data.email_body || fallback.email_body),
    linkedin_body: String(result.data.linkedin_body || fallback.linkedin_body),
    mocked: result.mocked,
  };
}

function templateDraft({ lead, icp, kind, bookingUrl }) {
  const fn = firstName(lead.name);
  const sell = icp?.what_we_sell || "AI-native operations, network modernization, and quantum-era security";
  const pain = asList(icp?.pains)[0] || "keeping infrastructure ready for AI and the next decade of security";
  const booking = bookingUrl || "https://cal.com/causq/30min";
  if (kind === "followup") {
    return {
      email_subject: `Following up, ${fn}`,
      email_body: `Hi ${fn},\n\nCircling back in case a short working session is useful. We help teams with ${sell}. If ${pain} is on your list this quarter, here is a time that works: ${booking}\n\nIf this is not relevant, reply and I will close the loop.\n\nCausQ`,
      linkedin_body: `Hi ${fn}, following up on my earlier note. Happy to share how CausQ approaches ${pain}. Open to a short conversation?`,
    };
  }
  return {
    email_subject: `${fn}, a practical note on ${pain.split(" ").slice(0, 6).join(" ")}`,
    email_body: `Hi ${fn},\n\nI work with CausQ. We help technology and security leaders with ${sell}.\n\nNoticed ${lead.company || "your team"} may be dealing with ${pain}. If a 30-minute briefing would help, you can pick a time here: ${booking}\n\nIf the timing is wrong, no need to reply.\n\nCausQ`,
    linkedin_body: `Hi ${fn}, I lead conversations at CausQ on ${sell}. If ${pain} is current for ${lead.company || "your team"}, glad to compare notes.`,
  };
}

function signalLabel(signal) {
  const map = {
    follows_us: "Follows CausQ",
    competitor_engagement: "Engaged with a competitor",
    hiring: "Hiring signal",
    active_in_space: "Active in our space",
    job_change: "Recent job change",
  };
  const base = map[signal.type] || signal.type;
  return signal.detail ? `${base}: ${signal.detail}` : base;
}
