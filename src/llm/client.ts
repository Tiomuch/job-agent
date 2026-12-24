import { z } from "zod";
import { addUsage, emptyUsage, type Usage } from "./cost.js";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface JsonChatOptions<S extends z.ZodType> {
  apiKey: string;
  /** Any OpenAI-compatible endpoint, e.g. https://api.x.ai/v1 */
  baseUrl: string;
  model: string;
  messages: ChatMessage[];
  schema: S;
  schemaName: string;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  maxAttempts?: number;
  timeoutMs?: number;
  /** Injected in tests so retries do not wait. */
  sleep?: (ms: number) => Promise<void>;
  /** How much the model "thinks" before answering. Less thinking is cheaper and faster. Omitted = provider default. */
  reasoningEffort?: ReasoningEffort;
}

export type ReasoningEffort = "none" | "low" | "medium" | "high";

export interface JsonChatResult<T> {
  value: T;
  /** The model name the API says it actually used. It can differ from the requested one (aliases, retired models). */
  servedModel?: string;
  usage: Usage;
  attempts: number;
  ms: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface RawUsage {
  prompt_tokens?: number;
  total_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  /** xAI reports the exact charge of every request in "ticks": 10,000,000,000 ticks = 1 USD. */
  cost_in_usd_ticks?: number;
}

/** Reads token counts defensively: providers differ in whether reasoning tokens are inside completion_tokens. */
export function parseUsage(raw: RawUsage | undefined): Usage {
  const prompt = raw?.prompt_tokens ?? 0;
  const total = raw?.total_tokens ?? prompt;
  return {
    promptTokens: prompt,
    cachedTokens: raw?.prompt_tokens_details?.cached_tokens ?? 0,
    outputTokens: Math.max(0, total - prompt), // total - prompt = everything that was billed as output
    billedUsd: typeof raw?.cost_in_usd_ticks === "number" ? raw.cost_in_usd_ticks / 1e10 : undefined,
  };
}

/**
 * Sends a chat request and returns an object validated by a Zod schema.
 * Retries on rate limits / server errors (with backoff) and on output that is not valid JSON for the schema.
 */
export async function chatJson<S extends z.ZodType>(opts: JsonChatOptions<S>): Promise<JsonChatResult<z.infer<S>>> {
  const doFetch = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  const maxAttempts = opts.maxAttempts ?? 4;
  const jsonSchema = z.toJSONSchema(opts.schema) as Record<string, unknown>;
  delete jsonSchema["$schema"];

  const body = JSON.stringify({
    model: opts.model,
    messages: opts.messages,
    ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
    response_format: {
      type: "json_schema",
      json_schema: { name: opts.schemaName, strict: true, schema: jsonSchema },
    },
  });

  const started = Date.now();
  let usage = emptyUsage();
  let lastError = "no attempt made";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response;
    try {
      res = await doFetch(`${opts.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey}` },
        body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
      });
    } catch (err) {
      lastError = `network error: ${err instanceof Error ? err.message : String(err)}`;
      if (attempt < maxAttempts) await sleep(1000 * 2 ** (attempt - 1));
      continue;
    }

    if (res.status === 429 || res.status >= 500) {
      lastError = `HTTP ${res.status}`;
      if (attempt < maxAttempts) await sleep(1000 * 2 ** (attempt - 1));
      continue;
    }
    if (!res.ok) {
      // 4xx (bad key, unknown model, bad request) will not fix itself: stop at once.
      const text = (await res.text()).slice(0, 500);
      throw new Error(`LLM request failed with HTTP ${res.status}: ${text}`);
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string | null; refusal?: string | null } }[];
      usage?: RawUsage;
    };
    usage = addUsage(usage, parseUsage(data.usage)); // failed attempts cost money too

    const message = data.choices?.[0]?.message;
    if (message?.refusal) {
      lastError = `model refused: ${message.refusal}`;
      continue;
    }
    try {
      const value = opts.schema.parse(JSON.parse(message?.content ?? ""));
      return { value, servedModel: data.model, usage, attempts: attempt, ms: Date.now() - started };
    } catch (err) {
      lastError = `invalid model output: ${err instanceof Error ? err.message.slice(0, 200) : String(err)}`;
    }
  }
  throw new Error(`LLM call failed after ${maxAttempts} attempts (${lastError})`);
}
