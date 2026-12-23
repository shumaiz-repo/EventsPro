import Anthropic from "@anthropic-ai/sdk";
import { ApiError as GeminiError, FinishReason, GoogleGenAI, ThinkingLevel } from "@google/genai";
import OpenAI from "openai";
import { AI_PROVIDERS, AI_PROVIDER_KEYS, type AiProviderKey } from "../ai-options";

// One small function per AI service. Each sends the same request and returns the same result.

export interface AiRequest {
  system: string;
  history: { role: "user" | "assistant"; text: string }[];
  images: { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string }[];
  text: string;
  /** JSON Schema the answer must follow. */
  schema: Record<string, unknown>;
}

export interface AiResult {
  outcome: "ok" | "too_long" | "refused" | "unusable";
  text: string;
  inputTokens: number;
  outputTokens: number;
}

/** Why a request failed, in terms the assistant can explain. */
export class AiFailure extends Error {
  constructor(
    public reason: "key" | "credit" | "busy" | "rejected" | "failed",
    public status?: number,
  ) {
    super(reason);
  }
}

const TIMEOUT_MS = 55_000;
const MAX_TOKENS = 16_000;

/** US dollars per million tokens, December 2026. */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-6": { input: 4, output: 20 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "gemini-3.8-flash": { input: 1.5, output: 7.5 }, // the price from January 2027
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gpt-6.3-astra": { input: 8, output: 40 },
  "gpt-6.2-sol": { input: 2, output: 10 },
  "gpt-6.1-terra": { input: 1, output: 5 },
  "gpt-6-luna": { input: 0.1, output: 0.5 },
};
/** A model missing from the list counts as expensive, so the monthly limit is never too loose. */
const UNKNOWN_PRICE = { input: 8, output: 40 };

export function costUsd(model: string, r: AiResult): number {
  const p = PRICES[model] ?? UNKNOWN_PRICE;
  return (r.inputTokens * p.input + r.outputTokens * p.output) / 1_000_000;
}

const env = (name: string) => process.env[name]?.trim() || "";

/** The site's own key, or "". Events use it only when the site owner allows it (see ai-keys.ts). */
export const siteKey = (p: AiProviderKey) => env(AI_PROVIDERS[p].keyName);
export const configuredProviders = () => AI_PROVIDER_KEYS.filter((p) => !!siteKey(p));

export function modelFor(p: AiProviderKey): string {
  if (p === "GEMINI") return env("GEMINI_MODEL") || "gemini-3.8-flash";
  if (p === "CHATGPT") return env("OPENAI_MODEL") || "gpt-6.2-sol";
  return env("CLAUDE_MODEL") || "claude-opus-5-6";
}

/** The same meaning for every service, from its HTTP status and message. */
function failure(status: number | undefined, message: string): AiFailure {
  if (/credit balance|insufficient_quota|exceeded your current quota.*billing/is.test(message)) return new AiFailure("credit", status);
  if (status === 401 || status === 403 || /api key not valid|api_key_invalid/i.test(message)) return new AiFailure("key", status);
  if (status === 429 || status === 503 || status === 529) return new AiFailure("busy", status);
  if (status === 400 || status === 404 || status === 413 || status === 422) return new AiFailure("rejected", status);
  return new AiFailure("failed", status);
}

async function askClaude(apiKey: string, model: string, r: AiRequest): Promise<AiResult> {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  try {
    const res = await client.beta.messages.create({
      model,
      max_tokens: MAX_TOKENS,
      system: r.system,
      output_config: { effort: "low", format: { type: "json_schema", schema: r.schema } },
      // If a safety filter stops the request by mistake, another Claude model answers it. Haiku has no such fallback.
      ...(model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }),
      messages: [
        ...r.history.map((h) => ({ role: h.role, content: h.text })),
        {
          role: "user" as const,
          content: [
            ...r.images.map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.data } })),
            { type: "text" as const, text: r.text },
          ],
        },
      ],
    });
    const stop = res.stop_reason;
    return {
      outcome: stop === "end_turn" ? "ok" : stop === "max_tokens" ? "too_long" : stop === "refusal" ? "refused" : "unusable",
      text: res.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
      inputTokens: res.usage.input_tokens,
      outputTokens: res.usage.output_tokens,
    };
  } catch (e) {
    if (e instanceof Anthropic.APIError) throw failure(e.status, e.message);
    throw e;
  }
}

async function askChatGpt(apiKey: string, model: string, r: AiRequest): Promise<AiResult> {
  const client = new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 1 });
  try {
    const res = await client.responses.create({
      model,
      instructions: r.system,
      max_output_tokens: MAX_TOKENS,
      reasoning: { effort: "low" },
      store: false, // don't keep the conversation at OpenAI for later use
      text: { format: { type: "json_schema", name: "guest_changes", schema: r.schema, strict: true } },
      input: [
        ...r.history.map((h) => ({ role: h.role, content: h.text })),
        {
          role: "user" as const,
          content: [
            ...r.images.map((img) => ({ type: "input_image" as const, detail: "high" as const, image_url: `data:${img.mediaType};base64,${img.data}` })),
            { type: "input_text" as const, text: r.text },
          ],
        },
      ],
    });
    const refused =
      res.incomplete_details?.reason === "content_filter" ||
      res.output.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal"));
    return {
      outcome: refused ? "refused" : res.status === "completed" ? "ok" : res.incomplete_details?.reason === "max_output_tokens" ? "too_long" : "unusable",
      text: res.output_text,
      inputTokens: res.usage?.input_tokens ?? 0,
      outputTokens: res.usage?.output_tokens ?? 0,
    };
  } catch (e) {
    if (e instanceof OpenAI.APIError) throw failure(e.status, `${e.code ?? ""} ${e.message}`);
    throw e;
  }
}

const GEMINI_REFUSED: (FinishReason | undefined)[] = [
  FinishReason.SAFETY, FinishReason.PROHIBITED_CONTENT, FinishReason.BLOCKLIST, FinishReason.SPII, FinishReason.RECITATION,
];

async function askGemini(apiKey: string, model: string, r: AiRequest): Promise<AiResult> {
  const client = new GoogleGenAI({ apiKey, vertexai: false, httpOptions: { timeout: TIMEOUT_MS } });
  try {
    const res = await client.models.generateContent({
      model,
      config: {
        systemInstruction: r.system,
        maxOutputTokens: MAX_TOKENS,
        responseMimeType: "application/json",
        responseJsonSchema: r.schema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
      contents: [
        ...r.history.map((h) => ({ role: h.role === "assistant" ? "model" : "user", parts: [{ text: h.text }] })),
        { role: "user", parts: [...r.images.map((img) => ({ inlineData: { mimeType: img.mediaType, data: img.data } })), { text: r.text }] },
      ],
    });
    const candidate = res.candidates?.[0];
    const stop = candidate?.finishReason;
    const refused = !!res.promptFeedback?.blockReason || GEMINI_REFUSED.includes(stop);
    return {
      outcome: refused ? "refused" : stop === FinishReason.STOP ? "ok" : stop === FinishReason.MAX_TOKENS ? "too_long" : "unusable",
      text: (candidate?.content?.parts ?? []).map((p) => (p.thought ? "" : (p.text ?? ""))).join(""),
      inputTokens: res.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: (res.usageMetadata?.candidatesTokenCount ?? 0) + (res.usageMetadata?.thoughtsTokenCount ?? 0),
    };
  } catch (e) {
    if (e instanceof GeminiError) throw failure(e.status, e.message);
    // Timeouts and lost connections reach us as plain errors from this library.
    throw new AiFailure("failed");
  }
}

/** Asks the company about the model, which is free and shows that the key works. */
export async function checkKey(provider: AiProviderKey, apiKey: string): Promise<void> {
  const model = modelFor(provider);
  const timeout = 15_000;
  try {
    if (provider === "GEMINI") await new GoogleGenAI({ apiKey, vertexai: false, httpOptions: { timeout } }).models.get({ model });
    else if (provider === "CHATGPT") await new OpenAI({ apiKey, timeout, maxRetries: 1 }).models.retrieve(model);
    else await new Anthropic({ apiKey, timeout, maxRetries: 1 }).models.retrieve(model);
  } catch (e) {
    if (e instanceof OpenAI.APIError) throw failure(e.status, `${e.code ?? ""} ${e.message}`);
    if (e instanceof Anthropic.APIError || e instanceof GeminiError) throw failure(e.status, e.message);
    throw new AiFailure("failed");
  }
}

export function askAi(provider: AiProviderKey, apiKey: string, model: string, request: AiRequest): Promise<AiResult> {
  if (provider === "GEMINI") return askGemini(apiKey, model, request);
  if (provider === "CHATGPT") return askChatGpt(apiKey, model, request);
  return askClaude(apiKey, model, request);
}
