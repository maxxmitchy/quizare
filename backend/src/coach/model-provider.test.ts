import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CoachModelProviderError,
  createCoachModelProvider,
} from "./model-provider.js";

const configured = {
  apiKey: "server-only-test-key",
  baseUrl: "https://models.example.test/v1",
  model: "test-model",
  maxOutputTokens: 700,
};

describe("UPSHIFT Coach model provider", () => {
  it("uses the trusted default endpoint when credentials and model are present", () => {
    const provider = createCoachModelProvider({ apiKey: configured.apiKey, model: configured.model });
    assert.ok(provider);
  });

  it("does not create a provider when server credentials or model are missing", () => {
    assert.equal(createCoachModelProvider({ ...configured, apiKey: undefined }), null);
    assert.equal(createCoachModelProvider({ ...configured, model: undefined }), null);
  });

  it("rejects non-HTTPS and credential-bearing provider endpoints", () => {
    assert.throws(
      () => createCoachModelProvider({ ...configured, baseUrl: "http://models.example.test/v1" }),
      (error: unknown) => error instanceof CoachModelProviderError && error.code === "COACH_PROVIDER_UNAVAILABLE",
    );
    assert.throws(
      () => createCoachModelProvider({ ...configured, baseUrl: "https://user:pass@models.example.test/v1" }),
      (error: unknown) => error instanceof CoachModelProviderError && error.code === "COACH_PROVIDER_UNAVAILABLE",
    );
  });

  it("sends bounded messages and server-held credentials to the configured endpoint", async () => {
    let calledUrl = "";
    let calledInit: RequestInit | undefined;
    const provider = createCoachModelProvider(configured, async (input, init) => {
      calledUrl = String(input);
      calledInit = init;
      return new Response(JSON.stringify({
        model: "test-model",
        choices: [{ message: { content: "Start by clarifying the buyer and the problem." } }],
        usage: { prompt_tokens: 120, completion_tokens: 18 },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    assert.ok(provider);
    const result = await provider.generate({
      messages: [
        { role: "system", content: "You are a careful coach." },
        { role: "user", content: "Help me clarify my next step." },
      ],
      maxOutputTokens: 1200,
    });
    assert.equal(calledUrl, "https://models.example.test/v1/chat/completions");
    assert.equal(new Headers(calledInit?.headers).get("authorization"), "Bearer server-only-test-key");
    const body = JSON.parse(String(calledInit?.body));
    assert.equal(body.model, "test-model");
    assert.equal(body.max_tokens, 700);
    assert.equal(body.stream, false);
    assert.equal(result.content, "Start by clarifying the buyer and the problem.");
    assert.deepEqual(result.usage, { inputTokens: 120, outputTokens: 18 });
  });

  it("does not leak provider error bodies or secrets", async () => {
    const provider = createCoachModelProvider(configured, async () =>
      new Response("private provider payload and secret", { status: 429 }));
    assert.ok(provider);
    await assert.rejects(
      () => provider.generate({ messages: [{ role: "user", content: "Help." }] }),
      (error: unknown) => error instanceof CoachModelProviderError &&
        error.status === 502 && !error.message.includes("private provider payload"),
    );
  });

  it("rejects malformed or empty provider responses", async () => {
    const provider = createCoachModelProvider(configured, async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: "" } }] }), { status: 200 }));
    assert.ok(provider);
    await assert.rejects(
      () => provider.generate({ messages: [{ role: "user", content: "Help." }] }),
      (error: unknown) => error instanceof CoachModelProviderError && error.code === "COACH_PROVIDER_INVALID_RESPONSE",
    );
  });

  it("rejects oversized or empty message payloads before making a provider call", async () => {
    let calls = 0;
    const provider = createCoachModelProvider(configured, async () => {
      calls += 1;
      return new Response("{}", { status: 200 });
    });
    assert.ok(provider);
    await assert.rejects(
      () => provider.generate({ messages: [{ role: "user", content: " " }] }),
      (error: unknown) => error instanceof CoachModelProviderError && error.status === 400,
    );
    assert.equal(calls, 0);
  });
});
