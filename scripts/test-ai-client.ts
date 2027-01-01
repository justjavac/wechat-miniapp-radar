import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createAiJsonCompletion } from "@/lib/ai-client";
import { getAiConfig } from "@/lib/ai-config";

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
