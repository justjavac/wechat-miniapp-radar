import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createAiJsonCompletion } from "@/lib/ai-client";
import { aiKeyUrl, getAiConfig } from "@/lib/ai-config";

const originalEnv = { ...process.env };
afterEach(() => {
  process.env = { ...originalEnv };
});

const messages = [{ role: "user" as const, content: "Return a JSON object" }];
const choices = [{ message: { content: '{"answer":"ok"}' } }];

test("a pasted Chat Completions URL keeps the custom prefix and provider identity", () => {
  for (const [base, provider] of [
    ["https://example.org/compat/v1", "custom"],
    ["https://openrouter.ai/api/v1", "openrouter"],
    ["https://api.openai.com/v1", "openai"]
  ]) {
    const config = getAiConfig({ NODE_ENV: "test", OPENAI_API_URL: ` ${base}/chat/completions/// ` });
    assert.equal(config.apiUrl, base);
    assert.equal(config.provider, provider);
  }
});

test("an error with partial choices triggers the configured fallback", async (t) => {
  process.env.OPENAI_API_KEY = "test";
  process.env.OPENAI_API_URL = "https://example.org/compat/v1";
  process.env.OPENAI_MODEL = "primary";
  process.env.OPENAI_FALLBACK_MODEL = "secondary";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://example.org/compat/v1/chat/completions");
    const { model } = JSON.parse(String(init.body));
    calls.push(model);
    return Response.json({ error: model === "primary" ? { message: "failed" } : null, choices });
  });

  const result = await createAiJsonCompletion({ messages });
  assert.deepEqual(calls, ["primary", "secondary"]);
  assert.deepEqual(result, { ok: true, value: { answer: "ok" }, model: "secondary", fallbackUsed: true, error: null });
});

test("provider details do not enter the error returned by the client", async (t) => {
  process.env.OPENAI_API_KEY = "test";
  process.env.OPENAI_API_URL = "https://example.org/v1";
  process.env.OPENAI_MODEL = "primary";
  process.env.OPENAI_FALLBACK_MODEL = "primary";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { message: "private detail", metadata: { raw: "private trace" } } }, { status: 429 })
  );

  const result = await createAiJsonCompletion({ messages });
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /HTTP 429/);
  assert.doesNotMatch(result.error ?? "", /private/);
});

test("the Xindu endpoint never borrows an OpenAI key or returns a key in config", async (t) => {
  process.env.OPENAI_API_URL = "https://xindu.xyz/v1/chat/completions/";
  process.env.OPENAI_API_KEY = "unrelated";
  delete process.env.XINDU_API_KEY;
  delete process.env.OPENAI_MODEL;
  delete process.env.OPENAI_FALLBACK_MODEL;
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ choices }));
  const config = getAiConfig();
  assert.equal(config.provider, "xindu");
  assert.equal(config.configured, false);
  assert.equal(config.apiUrl, "https://xindu.xyz/v1");
  assert.equal(aiKeyUrl(config.provider), "https://xindu.xyz");
  assert.equal((await createAiJsonCompletion({ messages })).ok, false);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(getAiConfig({ NODE_ENV: "test", XINDU_API_KEY: "gateway-only" }).configured, false);
  assert.equal(getAiConfig({ NODE_ENV: "test", OPENAI_API_URL: "https://xindu.xyz.example/v1" }).provider, "custom");
});

test("pasting the Xindu homepage or an explicit HTTPS port still requires its own key", () => {
  for (const url of ["https://xindu.xyz", "https://XINDU.xyz:443/v1/chat/completions"]) {
    const config = getAiConfig({ NODE_ENV: "test", OPENAI_API_URL: url, OPENAI_API_KEY: "unrelated" });
    assert.equal(config.apiUrl, "https://xindu.xyz/v1");
    assert.equal(config.configured, false);
  }
});

test("Xindu uses its own key, endpoint and model IDs without OpenRouter headers", async (t) => {
  process.env.OPENAI_API_URL = "https://xindu.xyz/v1";
  process.env.XINDU_API_KEY = "gateway-only";
  process.env.OPENAI_API_KEY = "unrelated";
  delete process.env.OPENAI_MODEL;
  delete process.env.OPENAI_FALLBACK_MODEL;
  const config = getAiConfig();
  assert.doesNotMatch(JSON.stringify(config), /gateway-only|unrelated/);
  assert.equal(config.model, "gpt-6.3-astra");
  assert.equal(config.fallbackModel, "claude-opus-5-6");
  const models: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    assert.equal(url, "https://xindu.xyz/v1/chat/completions");
    assert.equal(headers.get("authorization"), "Bearer gateway-only");
    assert.equal(headers.has("http-referer"), false);
    assert.equal(headers.has("x-title"), false);
    const { model } = JSON.parse(String(init.body));
    models.push(model);
    return Response.json({ choices });
  });
  for (const model of [config.model, config.fallbackModel, "gemini-4-argon"]) {
    process.env.OPENAI_MODEL = model;
    const result = await createAiJsonCompletion({ messages });
    assert.equal(result.ok, true);
    assert.equal(result.fallbackUsed, false);
  }
  assert.deepEqual(models, ["gpt-6.3-astra", "claude-opus-5-6", "gemini-4-argon"]);
});
