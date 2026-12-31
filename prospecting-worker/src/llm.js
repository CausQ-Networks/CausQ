import { parseJsonSafe } from "./util.js";

export function llmConfigured(env) {
  return Boolean(env.LLM_API_KEY);
}

export function classifyLlmError(message, status) {
  const text = String(message || "");
  const code = Number(status || 0);
  if (/insufficient_quota|exceeded your current quota|billing_hard_limit|credit/i.test(text)) {
    return {
      state: "quota",
      message: "AI credits exhausted. Add OpenAI credits.",
    };
  }
  if (code === 429 || /\b429\b/.test(text) || /rate limit/i.test(text)) {
    return {
      state: "rate_limit",
      message: "The AI provider is rate limiting requests. Retry shortly.",
    };
  }
  return {
    state: "error",
    message: text.slice(0, 240) || "LLM request failed",
  };
}

export async function completeJson(env, { system, user, fallback }) {
  if (!llmConfigured(env)) {
    await recordLlmOutcome(env, { state: "missing", message: "No LLM key. Sample scoring is on." });
    return { data: fallback, mocked: true };
  }
  try {
    const text = await completeText(env, { system, user, json: true });
    const data = extractJson(text);
    if (!data) {
      await recordLlmOutcome(env, { state: "error", message: "llm json parse failed" });
      return { data: fallback, mocked: true, error: "llm json parse failed" };
    }
    await recordLlmOutcome(env, { state: "ok", message: "LLM responding" });
    return { data, mocked: false };
  } catch (err) {
    const classified = classifyLlmError(err && err.message ? err.message : err, err && err.status);
    console.error("llm error", err && err.message ? err.message : err);
    await recordLlmOutcome(env, classified);
    return { data: fallback, mocked: true, error: classified.message, llm_state: classified.state };
  }
}

export async function completeText(env, { system, user, json = false }) {
  const provider = String(env.LLM_PROVIDER || "openai").toLowerCase();
  if (provider === "anthropic") return anthropicComplete(env, { system, user, json });
  return openaiComplete(env, { system, user, json });
}

export async function readLlmStatus(env, workspaceId) {
  if (!llmConfigured(env)) {
    return { state: "missing", message: "No LLM key. Sample scoring is on.", configured: false };
  }
  if (!env.DB || !workspaceId) {
    return { state: "ready", message: "LLM key is set.", configured: true };
  }
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE workspace_id = ? AND key = 'llm_status'")
      .bind(workspaceId)
      .first();
    const parsed = parseJsonSafe(row && row.value, null);
    if (parsed && parsed.state) return { ...parsed, configured: true };
  } catch (err) {
    console.error("llm status read failed", err && err.message ? err.message : err);
  }
  return { state: "ready", message: "LLM key is set.", configured: true };
}

async function recordLlmOutcome(env, outcome) {
  if (!env.DB) return;
  const workspaceId = env.DEFAULT_WORKSPACE_ID || "ws_causq";
  try {
    await env.DB.prepare("INSERT OR REPLACE INTO settings (workspace_id, key, value) VALUES (?, 'llm_status', ?)")
      .bind(workspaceId, JSON.stringify({ ...outcome, at: new Date().toISOString() }))
      .run();
  } catch (err) {
    console.error("llm status persist failed", err && err.message ? err.message : err);
  }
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
    const err = new Error(`LLM ${res.status}: ${t.slice(0, 400)}`);
    err.status = res.status;
    throw err;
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
    const err = new Error(`LLM ${res.status}: ${t.slice(0, 400)}`);
    err.status = res.status;
    throw err;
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
