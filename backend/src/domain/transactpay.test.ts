import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync } from "node:crypto";
import { describe, it } from "node:test";
import {
  TRANSACTPAY_API_BASE_URL,
  assertTransactPayLiveMoneyDisabled,
  buildTransactPayOrderPayload,
  buildTransactPayPayoutPayload,
  encryptTransactPayPayload,
  loadTransactPayEnvironment,
  parseTransactPayWebhook,
} from "./transactpay.js";

const customer = {
  firstName: "Ada", lastName: "Okafor",
  email: "ada@example.com", mobile: "+2348012345678",
};
const order = () => ({
  reference: "reward_fund_quiz_123",
  amountMinor: 1_250_050,
  currency: "NGN" as const,
  description: "QUIZARE Reward Challenge funding",
  redirectUrl: "https://quizare.example/reward-return",
  customer,
});

describe("TransactPay provider contract", () => {
  it("defaults to disabled sandbox mode and refuses every live mode", () => {
    const config = loadTransactPayEnvironment({});
    assert.equal(config.mode, "sandbox");
    assert.equal(config.enabled, false);
    assert.equal(config.liveMoneyEnabled, false);
    assert.equal(config.apiBaseUrl, TRANSACTPAY_API_BASE_URL);
    assert.throws(() => loadTransactPayEnvironment({ TRANSACTPAY_MODE: "live" }), /live money movement is disabled/i);
    assert.throws(() => loadTransactPayEnvironment({ TRANSACTPAY_MODE: "production-ish" }), /must be either sandbox or live/i);
    assert.throws(() => loadTransactPayEnvironment({ TRANSACTPAY_LIVE_MONEY_ENABLED: "true" }), /live money movement is disabled/i);
    assert.throws(() => loadTransactPayEnvironment({ TRANSACTPAY_API_BASE_URL: "http://localhost:8080" }), /documented HTTPS API host/i);
  });

  it("converts kobo to a two-decimal NGN amount for the documented create-order payload", () => {
    const payload = buildTransactPayOrderPayload(order());
    assert.deepEqual(payload.order, {
      amount: 12_500.5,
      reference: "reward_fund_quiz_123",
      description: "QUIZARE Reward Challenge funding",
      currency: "NGN",
    });
    assert.deepEqual(payload.payment, { RedirectUrl: "https://quizare.example/reward-return" });
    assert.deepEqual(payload.customer, {
      firstname: "Ada", lastname: "Okafor", mobile: "+2348012345678",
      country: "NG", email: "ada@example.com",
    });
  });

  it("rejects invalid references, unsafe amounts, non-NGN currency and insecure return URLs", () => {
    assert.throws(() => buildTransactPayOrderPayload({ ...order(), reference: "bad" }));
    assert.throws(() => buildTransactPayOrderPayload({ ...order(), amountMinor: 1.1 }));
    assert.throws(() => buildTransactPayOrderPayload({ ...order(), currency: "USD" as "NGN" }));
    assert.throws(() => buildTransactPayOrderPayload({ ...order(), redirectUrl: "http://quizare.example/return" }));
    assert.throws(() => buildTransactPayOrderPayload({ ...order(), customer: { ...customer, email: "bad" } }));
  });

  it("encrypts checkout payloads with RSA PKCS#1 v1.5 and base64 encodes the ciphertext", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const encrypted = encryptTransactPayPayload({ hello: "QUIZARE" }, publicKey);
    assert.ok(/^[A-Za-z0-9+/]+=*$/.test(encrypted));
    assert.equal(Buffer.from(encrypted, "base64").length, 256);
    assert.ok(privateKey.includes("BEGIN PRIVATE KEY"));
    const jwk = createPublicKey(publicKey).export({ format: "jwk" });
    const fromBase64Url = (value: string) => Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("base64");
    const xmlKey = `2048!<RSAKeyValue><Modulus>${fromBase64Url(jwk.n!)}</Modulus><Exponent>${fromBase64Url(jwk.e!)}</Exponent></RSAKeyValue>`;
    const transactPayKey = Buffer.from(xmlKey, "utf8").toString("base64");
    const xmlEncrypted = encryptTransactPayPayload({ hello: "QUIZARE" }, transactPayKey);
    assert.equal(Buffer.from(xmlEncrypted, "base64").length, 256);
    assert.throws(() => encryptTransactPayPayload({ hello: "QUIZARE" }, "not-a-key"));
  });

  it("builds an NGN bank payout payload in naira, not kobo", () => {
    const payload = buildTransactPayPayoutPayload({
      clientReference: "reward_payout_quiz_123",
      accountNumber: "0123456789",
      bankCode: "000033",
      accountName: "Ada Okafor",
      amountMinor: 5_000_000,
      currency: "NGN",
      description: "QUIZARE Reward Challenge prize",
    });
    assert.deepEqual(payload, {
      payoutDetails: [{
        clientReference: "reward_payout_quiz_123",
        accountNumber: "0123456789",
        bankCode: "000033",
        amount: 50_000,
        description: "QUIZARE Reward Challenge prize",
        accountName: "Ada Okafor",
        creditCurrency: "NGN",
        debitCurrency: "NGN",
      }],
    });
    assert.throws(() => buildTransactPayPayoutPayload({
      clientReference: "reward_payout_quiz_123", accountNumber: "123",
      bankCode: "000033", accountName: "Ada Okafor", amountMinor: 5_000_000,
      currency: "NGN", description: "Reward",
    }));
  });

  it("parses documented collection and payout notifications without trusting them", () => {
    const collection = parseTransactPayWebhook({
      data: {
        orderReference: "reward_fund_quiz_123",
        paymentReference: "PGW-PAYREF-123456789",
        productName: "Collection",
        totalAmountCharged: 12_500.5,
        status: "Successful",
        currencyName: "NGN",
      },
    });
    assert.equal(collection.accepted, true);
    if (collection.accepted) {
      assert.equal(collection.verified, false);
      assert.equal(collection.amountMinor, 1_250_050);
      assert.equal(collection.merchantReference, "reward_fund_quiz_123");
    }
    const payout = parseTransactPayWebhook({
      Data: {
        PayoutReference: "PGW-PAYOUT-123456789",
        ProductName: "Payout",
        Amount: 50_000,
        Status: "Successful",
        Currency: "NGN",
      },
    });
    assert.equal(payout.accepted, true);
    if (payout.accepted) {
      assert.equal(payout.verified, false);
      assert.equal(payout.eventType, "PAYOUT_SUCCESS");
      assert.equal(payout.amountMinor, 5_000_000);
    }
  });

  it("rejects malformed webhooks and never treats documented unsigned notifications as verified", () => {
    assert.deepEqual(parseTransactPayWebhook({}), { accepted: false, reason: "INVALID_PAYLOAD" });
    const event = parseTransactPayWebhook({
      data: {
        orderReference: "reward_fund_quiz_123",
        paymentReference: "PGW-PAYREF-123456789",
        productName: "Collection",
        totalAmountCharged: 10,
        status: "Successful",
        currencyName: "NGN",
      },
    });
    assert.equal(event.accepted, true);
    if (event.accepted) assert.equal(event.verified, false);
  });

  it("keeps the live money execution guard closed", () => {
    assert.throws(assertTransactPayLiveMoneyDisabled, (error: unknown) =>
      error instanceof Error && "code" in error && error.code === "TRANSACTPAY_LIVE_MONEY_DISABLED");
  });
});
