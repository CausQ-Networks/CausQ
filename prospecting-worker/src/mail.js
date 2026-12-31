import { htmlEscape } from "./util.js";

const MS_API = "https://api.mailersend.com/v1";

export async function sendEmail(env, { to, subject, text, html, unsubscribeUrl }) {
  if (!env.MAILERSEND_API_KEY) {
    console.warn(`MailerSend not configured, mocked send '${subject}' to ${to.email}`);
    return { ok: true, mocked: true };
  }

  const payload = {
    from: { email: env.FROM_EMAIL || "hello@causq.com", name: env.FROM_NAME || "CausQ" },
    to: [to],
    subject,
    text,
    html: html || `<p>${htmlEscape(text).replace(/\n/g, "<br>")}</p>`,
    headers: unsubscribeUrl
      ? [
          { name: "List-Unsubscribe", value: `<${unsubscribeUrl}>` },
          { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" },
        ]
      : undefined,
  };

  const res = await fetch(`${MS_API}/email`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.MAILERSEND_API_KEY}`,
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify(payload),
  });
  if (res.status !== 202 && !res.ok) {
    const t = await res.text();
    throw new Error(`MailerSend ${res.status}: ${t.slice(0, 300)}`);
  }
  return { ok: true, mocked: false };
}

export function wrapOutreachHtml({ body, unsubscribeUrl, bookingUrl }) {
  const safe = htmlEscape(body).replace(/\n/g, "<br>");
  return (
    `<div style="font-family:Instrument Sans,Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#1c2a3d;max-width:560px">` +
    `<p>${safe}</p>` +
    (bookingUrl
      ? `<p><a href="${htmlEscape(bookingUrl)}" style="color:#0891b2">Book a 30-minute briefing</a></p>`
      : "") +
    `<p style="color:#6b7587;font-size:12px;margin-top:28px">CausQ · <a href="https://causq.com" style="color:#0891b2">causq.com</a>` +
    (unsubscribeUrl
      ? ` · <a href="${htmlEscape(unsubscribeUrl)}" style="color:#6b7587">Unsubscribe</a>`
      : "") +
    `</p></div>`
  );
}
