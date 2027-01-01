export const DEFAULT_OPENAI_API_URL = "https://api.openai.com/v1";
export const OPENROUTER_API_URL = "https://openrouter.ai/api/v1";
export const XINDU_API_URL = "https://xindu.xyz/v1";
export const DEFAULT_OPENAI_MODEL = "openai/gpt-oss-20b:free";
export const DEFAULT_OPENAI_FALLBACK_MODEL = "nvidia/nemotron-nano-9b-v2:free";

export type AiProvider = "openai" | "openrouter" | "xindu" | "custom";

export interface AiConfig {
  configured: boolean;
  apiKeyConfigured: boolean;
  apiUrl: string;
  model: string;
  fallbackModel: string;
  provider: AiProvider;
}

function normalizeApiUrl(value: string | undefined) {
  const trimmed = value?.trim();
  const url = trimmed || DEFAULT_OPENAI_API_URL;
  if (URL.canParse(url) && new URL(url).hostname === "xindu.xyz") return XINDU_API_URL;
  return url.replace(/\/+$/, "").replace(/\/+chat\/completions$/i, "");
}

function providerForApiUrl(apiUrl: string): AiProvider {
  const normalized = apiUrl.toLowerCase();
  if (normalized === OPENROUTER_API_URL) return "openrouter";
  if (normalized === XINDU_API_URL) return "xindu";
  if (normalized === DEFAULT_OPENAI_API_URL) return "openai";
  return "custom";
}

export function aiKeyName(provider: AiProvider) {
  return provider === "xindu" ? "XINDU_API_KEY" : "OPENAI_API_KEY";
}

export function aiKeyUrl(provider: AiProvider) {
  if (provider === "xindu") return "https://xindu.xyz";
  if (provider === "openrouter") return "https://openrouter.ai/keys";
  if (provider === "openai") return "https://platform.openai.com/api-keys";
  return null;
}

export function getAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const apiUrl = normalizeApiUrl(env.OPENAI_API_URL);
  const provider = providerForApiUrl(apiUrl);
  const apiKeyConfigured = Boolean(env[aiKeyName(provider)]?.trim());
  const model = env.OPENAI_MODEL?.trim() || (provider === "xindu" ? "gpt-6.3-astra" : DEFAULT_OPENAI_MODEL);
  const fallbackModel =
    env.OPENAI_FALLBACK_MODEL?.trim() || (provider === "xindu" ? "claude-opus-5-6" : DEFAULT_OPENAI_FALLBACK_MODEL);

  return {
    configured: apiKeyConfigured,
    apiKeyConfigured,
    apiUrl,
    model,
    fallbackModel,
    provider
  };
}

export function describeAiProvider(provider: AiProvider) {
  if (provider === "openrouter") return "OpenRouter";
  if (provider === "xindu") return "Xindu";
  if (provider === "custom") return "Custom OpenAI-compatible endpoint";
  return "OpenAI";
}
