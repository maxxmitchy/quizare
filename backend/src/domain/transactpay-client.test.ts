import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { describe, it } from "node:test";
import { TransactPaySandboxClient } from "../integrations/transactpay-sandbox-client.js";

const { publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
const env = {
  TRANSACTPAY_MODE: "sandbox",
  TRANSACTPAY_ENABLED: "true",
  TRANSACTPAY_PUBLIC_KEY: "sandbox-public-key",
  TRANSACTPAY_SECRET_KEY: "sandbox-secret-key",
  TRANSACTPAY_ENCRYPTION_PUBLIC_KEY: publicKey,
};
const order = {
  reference: "reward_fund_quiz_123", amountMinor: 250_000, currency: "NGN" as const,
  description: "QUIZARE Reward Challenge", redirectUrl: "https://quizare.example/return",
  customer: { firstName: "Ada", lastName: "Okafor", email: "ada@example.com", mobile: "+2348012345678" },
};
const payout = {
  clientReference: "reward_payout_quiz_123", accountNumber: "0123456789",
  bankCode: "000033", accountName: "Ada Okafor", amountMinor: 250_000,
  currency: "NGN" as const, description: "QUIZARE reward",
};

describe("TransactPay sandbox HTTP client", () => {
  it("refuses all requests unless sandbox is explicitly enabled", async () => {
    const client = new TransactPaySandboxClient({ ...env, TRANSACTPAY_ENABLED: "false" }, async () => {
      throw new Error("network must not be called");
    });
    await assert.rejects(() => client.createCheckout(order), /adapter is disabled/i);
  });

  it("creates an encrypted sandbox checkout order and validates the hosted return URL", async () => {
    let requestedUrl = "";
    let requestBody: Record<string, unknown> = {};
    let apiKey = "";
    const client = new TransactPaySandboxClient(env, async (input, init) => {
      requestedUrl = String(input);
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      apiKey = new Headers(init?.headers).get("api-key") ?? "";
      return new Response(JSON.stringify({
        status: "success", statusCode: "01",
        data: { paymentUrl: "https://checkout.transactpay.ai/session/abc" },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await client.createCheckout(order);
    assert.equal(requestedUrl, "https://payment-api-service.transactpay.ai/payment/order/create");
    assert.equal(apiKey, "sandbox-public-key");
    assert.equal(typeof requestBody.data, "string");
    assert.equal(result.reference, order.reference);
    assert.equal(result.checkoutUrl, "https://checkout.transactpay.ai/session/abc");
  });

  it("verifies a funding order through the encrypted server-to-server status endpoint", async () => {
    let requestedUrl = "";
    let requestBody: Record<string, unknown> = {};
    const client = new TransactPaySandboxClient(env, async (input, init) => {
      requestedUrl = String(input);
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        status: "success", statusCode: "00",
        data: { order: { reference: order.reference, processorReference: "TRNPAY-123456789", amount: 2_500, currency: "NGN", status: "Successful" } },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await client.verifyFundingOrder(order.reference);
    assert.equal(requestedUrl, "https://payment-api-service.transactpay.ai/payment/order/status");
    assert.equal(typeof requestBody.data, "string");
    assert.equal(result.status, "PAID");
    assert.equal(result.clientReference, payout.clientReference);
    assert.equal(result.amountMinor, payout.amountMinor);
    assert.equal(result.currency, "NGN");
    assert.equal(result.amountMinor, 250_000);
    assert.equal(result.currency, "NGN");
  });

  it("does not invent a matching merchant reference when the provider omits it", async () => {
    const client = new TransactPaySandboxClient(env, async () =>
      new Response(JSON.stringify({
        status: "success", statusCode: "00",
        data: { order: { processorReference: "TRNPAY-123456789", amount: 2_500, currency: "NGN", status: "Successful" } },
      }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const result = await client.verifyFundingOrder(order.reference);
    assert.equal(result.reference, "");
    assert.equal(result.status, "PAID");
  });

  it("verifies a Nigerian payout beneficiary before a payout can be built", async () => {
    let requestBody: Record<string, unknown> = {};
    let encryptionHeader = "";
    const client = new TransactPaySandboxClient(env, async (_input, init) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      encryptionHeader = new Headers(init?.headers).get("encryption") ?? "";
      return new Response(JSON.stringify({
        status: "success", statusCode: "00",
        data: { accountNumber: "0123456789", bankCode: "000033", accountName: "Ada Okafor" },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await client.verifyPayoutBeneficiary({ accountNumber: "0123456789", bankCode: "000033" });
    assert.equal(typeof requestBody.data, "string");
    assert.equal(encryptionHeader, "RSA");
    assert.equal(result.accountName, "Ada Okafor");
  });

  it("requests a full/partial refund in naira and records it as pending, not completed", async () => {
    let apiKey = "";
    let requestBody: Record<string, unknown> = {};
    const client = new TransactPaySandboxClient(env, async (_input, init) => {
      apiKey = new Headers(init?.headers).get("api-key") ?? "";
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        status: true,
        data: { refundReference: "refund_123456789", transaction: { reference: "TRNPAY-123456789" }, status: "pending" },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await client.requestRefund({
      originalProviderReference: "TRNPAY-123456789",
      amountMinor: 250_000,
      currency: "NGN",
      reason: "Reward challenge expired without a winner",
    });
    assert.equal(apiKey, "sandbox-secret-key");
    assert.equal(requestBody.reference, "TRNPAY-123456789");
    assert.equal(requestBody.Amount, "2500.00");
    assert.equal(result.status, "REFUND_PENDING");
    assert.equal(result.refundReference, "refund_123456789");
  });

  it("does not treat the original transaction reference as a refund identifier", async () => {
    const client = new TransactPaySandboxClient(env, async () => new Response(JSON.stringify({
      status: true,
      data: { transaction: { reference: "TRNPAY-ORIGINAL-123" }, status: "pending" },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const result = await client.requestRefund({
      originalProviderReference: "TRNPAY-ORIGINAL-123",
      amountMinor: 250_000, currency: "NGN", reason: "Challenge expired",
    });
    assert.equal(result.refundReference, null);
  });

  it("does not mistake a payout initiation acknowledgement for settlement", async () => {
    const client = new TransactPaySandboxClient(env, async (_input, init) => {
      const payload = JSON.parse(String(init?.body)) as { payoutDetails: Array<{ amount: number; creditCurrency: string }> };
      assert.equal(payload.payoutDetails[0]?.amount, 2_500);
      assert.equal(payload.payoutDetails[0]?.creditCurrency, "NGN");
      return new Response(JSON.stringify({
        status: "success", statusCode: "00",
        data: [{ payoutReference: "PGW-PAYOUT-123456789" }],
        batchReference: "PGW-BATCH-123456789",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await client.initiatePayout(payout);
    assert.equal(result.status, "PROCESSING");
    assert.equal(result.payoutReference, "PGW-PAYOUT-123456789");
    assert.equal(result.batchReference, "PGW-BATCH-123456789");
  });

  it("uses the secret key for payout requery and only reports paid on provider status", async () => {
    let requestUrl = "";
    let apiKey = "";
    const client = new TransactPaySandboxClient(env, async (input, init) => {
      requestUrl = String(input);
      apiKey = new Headers(init?.headers).get("api-key") ?? "";
      return new Response(JSON.stringify({
        status: true, code: "00",
        data: { clientReference: payout.clientReference, providerReference: "PGW-PAYOUT-123456789", amount: 2500, currency: "NGN", status: "Successful" },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await client.requeryPayout(payout.clientReference);
    assert.ok(requestUrl.includes("/payout/requery?clientReference=reward_payout_quiz_123"));
    assert.equal(apiKey, "sandbox-secret-key");
    assert.equal(result.status, "PAID");
  });

  it("does not manufacture payout identity or settlement fields when TransactPay omits them", async () => {
    const client = new TransactPaySandboxClient(env, async () =>
      new Response(JSON.stringify({
        status: true, code: "00",
        data: { status: "Successful", providerReference: "PGW-PAYOUT-123456789" },
      }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const result = await client.requeryPayout(payout.clientReference);
    assert.equal(result.status, "UNKNOWN");
    assert.equal(result.clientReference, null);
    assert.equal(result.amountMinor, null);
    assert.equal(result.currency, null);
  });

  it("rejects provider responses that cannot be reconciled to a checkout URL or payout reference", async () => {
    const noCheckout = new TransactPaySandboxClient(env, async () =>
      new Response(JSON.stringify({ status: "success", statusCode: "00", data: {} }), { status: 200 }));
    await assert.rejects(() => noCheckout.createCheckout(order), /checkout URL could not be identified/i);
    const noPayoutRef = new TransactPaySandboxClient(env, async () =>
      new Response(JSON.stringify({ status: "success", statusCode: "00", data: [] }), { status: 200 }));
    await assert.rejects(() => noPayoutRef.initiatePayout(payout), /no identifiable payout reference/i);
  });
});
