const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function smtpConfig(env) {
  const port = Number(env.SMTP_PORT || 465);
  const secure = String(env.SMTP_SECURE || (port === 465 ? "on" : "off")).toLowerCase();
  return {
    host: env.SMTP_HOST || "smtp.zoho.in",
    port,
    user: env.SMTP_USER || env.FROM_EMAIL || "hello@causq.com",
    password: env.SMTP_PASSWORD || "",
    secureTransport: secure === "off" || secure === "false" ? "off" : "on",
  };
}

export function buildRfc5322({
  fromEmail,
  fromName,
  toEmail,
  toName,
  subject,
  text,
  html,
  unsubscribeUrl,
  replyTo,
  messageId,
  date = new Date(),
}) {
  const boundary = `causq_${crypto.randomUUID().replace(/-/g, "")}`;
  const id = messageId || `<${crypto.randomUUID()}@causq.com>`;
  const reply = replyTo || fromEmail;
  const unsubMailto = `mailto:${fromEmail}?subject=unsubscribe`;
  const headers = [
    `From: ${formatAddress(fromName, fromEmail)}`,
    `To: ${formatAddress(toName, toEmail)}`,
    `Subject: ${encodeHeader(subject || "")}`,
    `Date: ${rfc2822Date(date)}`,
    `Message-ID: ${id}`,
    `Reply-To: ${reply}`,
    "MIME-Version: 1.0",
  ];
  if (unsubscribeUrl) {
    headers.push(`List-Unsubscribe: <${unsubscribeUrl}>, <${unsubMailto}>`);
    headers.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  }

  let body;
  if (html) {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    body = [
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      normalizeBody(text || ""),
      `--${boundary}`,
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      normalizeBody(html),
      `--${boundary}--`,
      "",
    ].join("\r\n");
  } else {
    headers.push("Content-Type: text/plain; charset=utf-8");
    headers.push("Content-Transfer-Encoding: 8bit");
    body = `${normalizeBody(text || "")}\r\n`;
  }

  return {
    messageId: id,
    raw: `${headers.join("\r\n")}\r\n\r\n${body}`,
  };
}

export function dotStuff(raw) {
  return String(raw)
    .replace(/\r?\n/g, "\r\n")
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
}

export async function sendSmtpMail(env, message, connectFn) {
  const cfg = smtpConfig(env);
  if (!cfg.password) {
    return { ok: true, mocked: true, provider: "zoho_smtp", detail: "SMTP_PASSWORD missing, send mocked" };
  }

  const connect = connectFn || (await defaultConnect());
  const socket = connect(
    { hostname: cfg.host, port: cfg.port },
    { secureTransport: cfg.secureTransport }
  );
  await socket.opened;

  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const inbox = createLineReader(reader);

  try {
    await expect(inbox, 220, "SMTP greeting");
    await command(writer, inbox, `EHLO causq.com`, 250, "EHLO");
    await command(writer, inbox, "AUTH LOGIN", 334, "AUTH LOGIN");
    await command(writer, inbox, btoa(cfg.user), 334, "SMTP username");
    const auth = await command(writer, inbox, btoa(cfg.password), 235, "SMTP password", true);
    if (auth.code !== 235) {
      throw smtpError(auth, "auth");
    }
    await command(writer, inbox, `MAIL FROM:<${message.fromEmail}>`, 250, "MAIL FROM");
    await command(writer, inbox, `RCPT TO:<${message.toEmail}>`, [250, 251], "RCPT TO");
    await command(writer, inbox, "DATA", 354, "DATA");
    const stuffed = dotStuff(message.raw);
    await writer.write(encoder.encode(`${stuffed}\r\n.\r\n`));
    const dataReply = await inbox.readReply();
    if (dataReply.code !== 250) throw smtpError(dataReply, "data");
    await writer.write(encoder.encode("QUIT\r\n"));
    return {
      ok: true,
      mocked: false,
      provider: "zoho_smtp",
      detail: dataReply.text,
      messageId: message.messageId,
    };
  } finally {
    try {
      writer.releaseLock();
    } catch {}
    try {
      reader.releaseLock();
    } catch {}
    try {
      await socket.close();
    } catch {}
  }
}

async function defaultConnect() {
  const mod = await import("cloudflare:sockets");
  return mod.connect;
}

function createLineReader(reader) {
  let buffer = "";
  return {
    async readReply() {
      const lines = [];
      while (true) {
        const line = await this.readLine();
        lines.push(line);
        if (/^\d{3} /.test(line) || /^\d{3}$/.test(line)) break;
        if (!/^\d{3}-/.test(line) && lines.length > 20) break;
      }
      const last = lines[lines.length - 1] || "";
      return { code: Number(last.slice(0, 3) || 0), text: lines.join("\n"), lines };
    },
    async readLine() {
      while (!buffer.includes("\n")) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      const idx = buffer.indexOf("\n");
      if (idx === -1) {
        const line = buffer;
        buffer = "";
        return line.replace(/\r$/, "");
      }
      const line = buffer.slice(0, idx).replace(/\r$/, "");
      buffer = buffer.slice(idx + 1);
      return line;
    },
  };
}

async function command(writer, inbox, line, expected, label, allowFail = false) {
  await writer.write(encoder.encode(`${line}\r\n`));
  const reply = await inbox.readReply();
  const codes = Array.isArray(expected) ? expected : [expected];
  if (!codes.includes(reply.code) && !allowFail) throw smtpError(reply, label);
  return reply;
}

async function expect(inbox, code, label) {
  const reply = await inbox.readReply();
  if (reply.code !== code) throw smtpError(reply, label);
  return reply;
}

export function smtpError(reply, stage) {
  const text = String(reply?.text || "");
  const code = reply?.code || 0;
  let kind = "smtp_error";
  if (stage === "auth" || code === 535 || /auth/i.test(text)) kind = "auth_failed";
  else if (/smtp.*(not|disabled|access)|not allowed to send|plan|relay/i.test(text) || code === 550 || code === 553) {
    kind = "smtp_access_denied";
  } else if (stage === "SMTP greeting" || code === 421) kind = "smtp_unavailable";
  const err = new Error(`${kind}: ${stage} failed (${code}) ${text}`.trim());
  err.kind = kind;
  err.smtp = reply;
  return err;
}

function formatAddress(name, email) {
  const cleanEmail = String(email || "").trim();
  const cleanName = String(name || "").replace(/"/g, "");
  return cleanName ? `"${cleanName}" <${cleanEmail}>` : cleanEmail;
}

function encodeHeader(value) {
  const s = String(value || "");
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${btoa(unescape(encodeURIComponent(s)))}?=`;
}

function rfc2822Date(date) {
  return date.toUTCString().replace("GMT", "+0000");
}

function normalizeBody(value) {
  return String(value || "").replace(/\r?\n/g, "\r\n");
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function randomSpacingMs() {
  return 1500 + Math.floor(Math.random() * 2500);
}
