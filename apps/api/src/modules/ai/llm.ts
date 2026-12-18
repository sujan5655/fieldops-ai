/**
 * Thin provider-agnostic LLM client.
 * Set AI_PROVIDER=anthropic|openai and the matching API key to enable.
 * When no key is configured every caller falls back to deterministic rules,
 * so the platform stays fully usable offline and in development.
 */

const PROVIDER = (process.env.AI_PROVIDER || "anthropic").toLowerCase();
const TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS || 20000);

export function llmEnabled() {
  if (PROVIDER === "openai") return Boolean(process.env.OPENAI_API_KEY);
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function llmLabel() {
  if (!llmEnabled()) return "rules";
  return PROVIDER === "openai"
    ? process.env.OPENAI_MODEL || "gpt-4o-mini"
    : process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
}

async function callAnthropic(system: string, user: string, maxTokens: number) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY as string,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { content: { type: string; text?: string }[] };
  return body.content.filter((c) => c.type === "text").map((c) => c.text).join("");
}

async function callOpenAI(system: string, user: string, maxTokens: number) {
  const res = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/chat/completions`, {
    method: "POST",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { choices: { message: { content: string } }[] };
  return body.choices[0]?.message.content ?? "";
}

export async function llmText(system: string, user: string, maxTokens = 800) {
  return PROVIDER === "openai"
    ? callOpenAI(system, user, maxTokens)
    : callAnthropic(system, user, maxTokens);
}

function extractJson(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.search(/[[{]/);
  const end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
  if (start === -1 || end === -1) throw new Error("No JSON in model output");
  return JSON.parse(raw.slice(start, end + 1));
}

export type AiSource = "llm" | "rules";

/**
 * Runs the LLM and parses JSON; on any failure (no key, timeout, bad JSON)
 * returns the rule-based result instead.
 */
export async function withLlmJson<T>(
  system: string,
  user: string,
  fallback: () => T | Promise<T>,
  merge: (llm: unknown, base: T) => T = (llm, base) => ({ ...base, ...(llm as object) }),
): Promise<{ data: T; source: AiSource }> {
  const base = await fallback();
  if (!llmEnabled()) return { data: base, source: "rules" };
  try {
    const text = await llmText(
      `${system}\nRespond with a single JSON object only, no prose.`,
      user,
    );
    return { data: merge(extractJson(text), base), source: "llm" };
  } catch (error) {
    console.warn("[ai] LLM call failed, using rules:", (error as Error).message);
    return { data: base, source: "rules" };
  }
}
