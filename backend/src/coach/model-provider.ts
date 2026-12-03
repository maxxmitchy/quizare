export type CoachMessageRole = "system" | "user" | "assistant";

export type CoachModelMessage = {
  role: CoachMessageRole;
  content: string;
};

export type CoachModelRequest = {
  messages: CoachModelMessage[];
  maxOutputTokens?: number;
};

export type CoachModelResponse = {
  content: string;
  model: string;
  usage: { inputTokens: number | null; outputTokens: number | null };
};

export type CoachModelProviderConfig = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  maxOutputTokens?: number;
};

export type CoachModelProviderErrorCode =
  | "COACH_PROVIDER_UNAVAILABLE"
  | "COACH_PROVIDER_REQUEST_FAILED"
  | "COACH_PROVIDER_INVALID_RESPONSE";

export class CoachModelProviderError extends Error {
  constructor(readonly code: CoachModelProviderErrorCode, message: string, readonly status: number) {
    super(message);
    this.name = "CoachModelProviderError";
  }
}

export interface CoachModelProvider {
  generate(request: CoachModelRequest): Promise<CoachModelResponse>;
}

type ChatCompletionPayload = {
  choices?: Array<{ message?: { content?: unknown } }>;
  model?: unknown;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
};

const safeTokenCount = (value: unknown): number | null =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null;

function providerEndpoint(baseUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new CoachModelProviderError("COACH_PROVIDER_UNAVAILABLE", "Coach model provider URL is invalid.", 503);
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new CoachModelProviderError("COACH_PROVIDER_UNAVAILABLE", "Coach model provider must use a trusted HTTPS endpoint.", 503);
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}/chat/completions`;
}

/**
 * OpenAI-compatible chat-completions adapter. Provider selection and secrets
 * are supplied only by server configuration; callers cannot select a URL,
 * model, token budget or credentials in an API request.
 */
export function createCoachModelProvider(
  config: CoachModelProviderConfig,
  fetchImpl: typeof fetch = fetch,
): CoachModelProvider | null {
  const apiKey = config.apiKey?.trim();
  const model = config.model?.trim();
  if (!apiKey || !model) return null;

  const endpoint = providerEndpoint(config.baseUrl?.trim() || "https://api.openai.com/v1");
  const configuredLimit = config.maxOutputTokens ?? 900;
  const maxOutputTokens = Number.isSafeInteger(configuredLimit)
    ? Math.min(1600, Math.max(128, configuredLimit))
    : 900;

  return {
    async generate(request) {
      if (!Array.isArray(request.messages) || request.messages.length < 1 || request.messages.length > 20 ||
          request.messages.some((message) =>
            !message || !["system", "user", "assistant"].includes(message.role) ||
            typeof message.content !== "string" || message.content.trim().length < 1 || message.content.length > 12_000)) {
        throw new CoachModelProviderError("COACH_PROVIDER_INVALID_RESPONSE", "Coach request is invalid.", 400);
      }
      const requestedLimit = request.maxOutputTokens ?? maxOutputTokens;
      const outputLimit = Number.isSafeInteger(requestedLimit)
        ? Math.min(maxOutputTokens, Math.max(128, requestedLimit))
        : maxOutputTokens;
      let response: Response;
      try {
        response = await fetchImpl(endpoint, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages: request.messages,
            max_tokens: outputLimit,
            temperature: 0.2,
            stream: false,
          }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        throw new CoachModelProviderError("COACH_PROVIDER_REQUEST_FAILED", "Coach could not reach its model provider. Try again shortly.", 503);
      }
      if (!response.ok) {
        throw new CoachModelProviderError("COACH_PROVIDER_REQUEST_FAILED", "Coach model provider rejected the request. Try again later.", 502);
      }
      let payload: ChatCompletionPayload;
      try {
        payload = await response.json() as ChatCompletionPayload;
      } catch {
        throw new CoachModelProviderError("COACH_PROVIDER_INVALID_RESPONSE", "Coach received an invalid model response.", 502);
      }
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content !== "string" || content.trim().length < 1 || content.length > 12_000) {
        throw new CoachModelProviderError("COACH_PROVIDER_INVALID_RESPONSE", "Coach received an empty or invalid model response.", 502);
      }
      return {
        content: content.trim(),
        model: typeof payload.model === "string" ? payload.model.slice(0, 120) : model,
        usage: {
          inputTokens: safeTokenCount(payload.usage?.prompt_tokens),
          outputTokens: safeTokenCount(payload.usage?.completion_tokens),
        },
      };
    },
  };
}
