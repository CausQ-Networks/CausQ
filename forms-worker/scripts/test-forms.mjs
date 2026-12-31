import worker from "../src/index.js";

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const env = {
  FROM_EMAIL: "hello@causq.com",
  FROM_NAME: "CausQ",
  NOTIFY_EMAIL: "hello@causq.com",
  SMTP_HOST: "smtp.zoho.in",
  SMTP_PORT: "465",
  SMTP_USER: "hello@causq.com",
};

async function call(path, { method = "GET", body, headers = {}, ip = "203.0.113.10" } = {}) {
  const init = { method, headers: { "CF-Connecting-IP": ip, Origin: "https://causq.com", ...headers } };
  if (body !== undefined) init.body = body;
  const res = await worker.fetch(new Request(`https://causq.com${path}`, init), env);
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {}
  return { res, data };
}

{
  const { res, data } = await call("/api/contact/health");
  assert(res.status === 200, "health status");
  assert(data.ok === true, "health body");
}

{
  const { res } = await call("/api/contact", { method: "OPTIONS" });
  assert(res.status === 204, "preflight status");
  assert(res.headers.get("Access-Control-Allow-Origin") === "https://causq.com", "preflight origin");
}

{
  const { res, data } = await call("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Jane Doe",
      email: "jane@company.com",
      company: "Example",
      orgsize: "Enterprise",
      interest: "Network Modernization",
      message: "Need a briefing",
    }),
    ip: "203.0.113.11",
  });
  assert(res.status === 200, `contact status ${res.status}`);
  assert(data.ok === true, "contact ok");
  assert(data.mocked === true, "contact mocked without SMTP_PASSWORD");
}

{
  const { res, data } = await call("/api/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "email=brief%40company.com&name=Ada",
    ip: "203.0.113.12",
  });
  assert(res.status === 200, "subscribe form status");
  assert(data.ok === true, "subscribe ok");
}

{
  const { res, data } = await call("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Bot", email: "bot@example.com", website: "https://spam.test" }),
    ip: "203.0.113.13",
  });
  assert(res.status === 200 && data.ok === true, "honeypot looks successful");
}

{
  const { res, data } = await call("/api/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "", email: "not-an-email" }),
    ip: "203.0.113.14",
  });
  assert(res.status === 400, "invalid contact rejected");
  assert(data.ok === false, "invalid contact body");
}

{
  const { res, data } = await call("/api/roles");
  assert(res.status === 200 && Array.isArray(data) && data.length >= 1, "roles list");
}

{
  let last;
  for (let i = 0; i < 9; i++) {
    last = await call("/api/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `rate${i}@company.com` }),
      ip: "203.0.113.99",
    });
  }
  assert(last.res.status === 429, "rate limit");
}

console.log("forms worker tests passed");
