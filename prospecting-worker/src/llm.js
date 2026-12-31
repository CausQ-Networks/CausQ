import { parseJsonSafe } from "./util.js";

export function llmConfigured(env) {
  return Boolean(env.LLM_API_KEY);
}

export async function completeJson(env, { system, user, fallback }) {
  if (!llmConfigured(env)) return { data: fallback, mocked: true };
  try {
    const text = await completeText(env, { system, user, json: true });
    const data = extractJson(text);
    if (!data) return { data: fallback, mocked: true, error: "llm json parse failed" };
    return { data, mocked: false };
  } catch (err) {
    console.error("llm error", err && err.message ? err.message : err);
    return { data: fallback, mocked: true, error: String(err && err.message ? err.message : err) };
  }
}

export async function completeText(env, { system, user, json = false }) {
  const provider = String(env.LLM_PROVIDER || "openai").toLowerCase();
  if (provider === "anthropic") return anthropicComplete(env, { system, user, json });
  return openaiComplete(env, { system, user, json });
}

async function openaiComplete(env, { system, user, json }) {
  const base = String(env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = env.LLM_MODEL || "gpt-4o-mini";
  const body = {
    model,
    temperature: 0.3,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  };
  if (json) body.response_format = { type: "json_object" };
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.LLM_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`LLM ${res.status}: ${t.slice(0, 240)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

async function anthropicComplete(env, { system, user, json }) {
  const base = String(env.LLM_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "");
  const model = env.LLM_MODEL || "claude-3-5-haiku-latest";
  const res = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: {
      "x-api-key": env.LLM_API_KEY,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      temperature: 0.3,
      system: json ? `${system}\nReturn only valid JSON.` : system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`LLM ${res.status}: ${t.slice(0, 240)}`);
  }
  const data = await res.json();
  return data.content?.[0]?.text || "";
}

function extractJson(text) {
  const raw = String(text || "").trim();
  const direct = parseJsonSafe(raw, null);
  if (direct) return direct;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) return parseJsonSafe(raw.slice(start, end + 1), null);
  return null;
}
