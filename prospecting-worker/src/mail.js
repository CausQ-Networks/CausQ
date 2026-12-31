import { htmlEscape } from "./util.js";
import { buildRfc5322, sendSmtpMail } from "./smtp.js";

const MS_API = "https://api.mailersend.com/v1";

export function emailProviderName(env) {
  return String(env.EMAIL_PROVIDER || "zoho_smtp").toLowerCase();
}

export function emailProviderStatus(env) {
  const provider = emailProviderName(env);
  if (provider === "mailersend") {
    return {
      provider,
      configured: Boolean(env.MAILERSEND_API_KEY),
      mocked: !env.MAILERSEND_API_KEY,
    };
  }
  return {
    provider: "zoho_smtp",
    configured: Boolean(env.SMTP_PASSWORD),
    mocked: !env.SMTP_PASSWORD,
    host: env.SMTP_HOST || "smtp.zoho.in",
    port: Number(env.SMTP_PORT || 465),
    user: env.SMTP_USER || env.FROM_EMAIL || "hello@causq.com",
  };
}

export async function sendEmail(env, { to, subject, text, html, unsubscribeUrl }) {
  const status = emailProviderStatus(env);
  if (status.mocked) {
    console.warn(`${status.provider} not configured, mocked send '${subject}' to ${to.email}`);
    return {
      ok: true,
      mocked: true,
      provider: status.provider,
      detail: status.provider === "mailersend" ? "MAILERSEND_API_KEY missing, send mocked" : "SMTP_PASSWORD missing, send mocked",
    };
  }
  if (status.provider === "mailersend") return sendMailerSend(env, { to, subject, text, html, unsubscribeUrl });
  return sendZohoSmtp(env, { to, subject, text, html, unsubscribeUrl });
}

async function sendZohoSmtp(env, { to, subject, text, html, unsubscribeUrl }) {
  const fromEmail = env.FROM_EMAIL || "hello@causq.com";
  const fromName = env.FROM_NAME || "CausQ";
  const built = buildRfc5322({
    fromEmail,
    fromName,
    toEmail: to.email,
    toName: to.name,
    subject,
    text,
    html: html || `<p>${htmlEscape(text || "").replace(/\n/g, "<br>")}</p>`,
    unsubscribeUrl,
    replyTo: fromEmail,
  });
  try {
    return await sendSmtpMail(env, {
      fromEmail,
      toEmail: to.email,
      raw: built.raw,
      messageId: built.messageId,
    });
  } catch (err) {
    const wrapped = new Error(err && err.message ? err.message : "SMTP send failed");
    wrapped.kind = err && err.kind ? err.kind : "smtp_error";
    throw wrapped;
  }
}

async function sendMailerSend(env, { to, subject, text, html, unsubscribeUrl }) {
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
  return { ok: true, mocked: false, provider: "mailersend", detail: "mailersend" };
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
