import { constants, createPublicKey, publicEncrypt } from "node:crypto";

export const TRANSACTPAY_API_BASE_URL = "https://payment-api-service.transactpay.ai";
export const TRANSACTPAY_PROVIDER = "TRANSACTPAY" as const;

export interface TransactPayEnvironment {
  mode: "sandbox" | "live";
  enabled: boolean;
  liveMoneyEnabled: false;
  apiBaseUrl: string;
  publicApiKey: string;
  secretApiKey: string;
  encryptionPublicKeyPem: string;
}

export interface TransactPayCustomer {
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
}

export interface TransactPayOrderInput {
  reference: string;
  amountMinor: number;
  currency: "NGN";
  description: string;
  redirectUrl: string;
  customer: TransactPayCustomer;
}

export interface TransactPayPayoutInput {
  clientReference: string;
  accountNumber: string;
  bankCode: string;
  accountName: string;
  amountMinor: number;
  currency: "NGN";
  description: string;
}

export type TransactPayWebhookDisposition =
  | { accepted: false; reason: "SIGNATURE_VERIFICATION_UNDOCUMENTED" }
  | { accepted: false; reason: "INVALID_PAYLOAD" }
  | {
      accepted: true;
      verified: false;
      eventType: "COLLECTION_SUCCESS" | "COLLECTION_FAILURE" | "PAYOUT_SUCCESS" | "PAYOUT_FAILURE";
      providerReference: string;
      merchantReference: string | null;
      amountMinor: number;
      currency: "NGN";
    };

const clean = (value: unknown, max = 160): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const validRef = (value: string) => /^[A-Za-z0-9_-]{8,100}$/.test(value);
const validAmount = (value: number) => Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000_000;

export function loadTransactPayEnvironment(env: NodeJS.ProcessEnv): TransactPayEnvironment {
  const requestedMode = env.TRANSACTPAY_MODE?.trim() || "sandbox";
  if (requestedMode !== "sandbox" && requestedMode !== "live") {
    throw new Error("TRANSACTPAY_MODE must be either sandbox or live.");
  }
  const mode = requestedMode;
  const enabled = env.TRANSACTPAY_ENABLED === "true";
  const apiBaseUrl = clean(env.TRANSACTPAY_API_BASE_URL, 300) || TRANSACTPAY_API_BASE_URL;
  const parsedBase = new URL(apiBaseUrl);
  if (parsedBase.protocol !== "https:" || parsedBase.hostname !== "payment-api-service.transactpay.ai") {
    throw new Error("TransactPay API base URL must use the documented HTTPS API host.");
  }
  if (mode === "live" || env.TRANSACTPAY_LIVE_MONEY_ENABLED === "true") {
    throw new Error("TransactPay live money movement is disabled in this QUIZARE release.");
  }
  return {
    mode,
    enabled,
    liveMoneyEnabled: false,
    apiBaseUrl,
    publicApiKey: clean(env.TRANSACTPAY_PUBLIC_KEY, 500),
    secretApiKey: clean(env.TRANSACTPAY_SECRET_KEY, 500),
    encryptionPublicKeyPem: clean(env.TRANSACTPAY_ENCRYPTION_PUBLIC_KEY, 8_000),
  };
}

export function buildTransactPayOrderPayload(input: TransactPayOrderInput): Record<string, unknown> {
  if (!validRef(input.reference) || !validAmount(input.amountMinor) || input.currency !== "NGN") {
    throw new Error("A valid reference and positive NGN amount in kobo are required.");
  }
  const redirect = new URL(input.redirectUrl);
  if (redirect.protocol !== "https:") throw new Error("TransactPay checkout return URL must use HTTPS.");
  const customer = {
    firstname: clean(input.customer.firstName, 80),
    lastname: clean(input.customer.lastName, 80),
    mobile: clean(input.customer.mobile, 32),
    country: "NG",
    email: clean(input.customer.email, 160),
  };
  if (!customer.firstname || !customer.lastname || !customer.mobile || !customer.email.includes("@")) {
    throw new Error("Complete customer name, email and mobile details are required for TransactPay checkout.");
  }
  return {
    customer,
    order: {
      amount: Number((input.amountMinor / 100).toFixed(2)),
      reference: input.reference,
      description: clean(input.description, 160) || "QUIZARE Reward Challenge funding",
      currency: "NGN",
    },
    payment: { RedirectUrl: redirect.toString() },
  };
}

function resolveTransactPayEncryptionKey(encodedKey: string) {
  if (encodedKey.includes("BEGIN PUBLIC KEY") || encodedKey.includes("BEGIN RSA PUBLIC KEY")) {
    return createPublicKey(encodedKey);
  }
  // TransactPay's encryption guide documents a base64-encoded XML RSA key
  // (RSAKeyValue with Modulus and Exponent), sometimes prefixed by a key-size marker.
  const normalized = encodedKey.trim().replace(/^\d{3,5}!/, "");
  let xml = "";
  try { xml = Buffer.from(normalized, "base64").toString("utf8").replace(/^\\d{3,5}!/, ""); } catch {
    throw new Error("TransactPay RSA encryption key is not valid base64 XML or PEM.");
  }
  const modulus = xml.match(/<Modulus>([^<]+)<\/Modulus>/i)?.[1];
  const exponent = xml.match(/<Exponent>([^<]+)<\/Exponent>/i)?.[1];
  if (!modulus || !exponent) throw new Error("TransactPay RSA XML key must contain Modulus and Exponent elements.");
  const toBase64Url = (value: string) => Buffer.from(value, "base64").toString("base64url");
  return createPublicKey({
    key: { kty: "RSA", n: toBase64Url(modulus), e: toBase64Url(exponent) },
    format: "jwk",
  });
}

/** TransactPay documents RSA PKCS#1 v1.5 encryption for the create-order payload. */
export function encryptTransactPayPayload(payload: Record<string, unknown>, encryptionPublicKey: string): string {
  const key = resolveTransactPayEncryptionKey(encryptionPublicKey);
  return publicEncrypt({
    key,
    padding: constants.RSA_PKCS1_PADDING,
  }, Buffer.from(JSON.stringify(payload), "utf8")).toString("base64");
}

export function buildTransactPayPayoutPayload(input: TransactPayPayoutInput): Record<string, unknown> {
  if (!validRef(input.clientReference) || !validAmount(input.amountMinor) || input.currency !== "NGN"
    || !/^\d{10}$/.test(input.accountNumber) || !/^\d{6}$/.test(input.bankCode)
    || clean(input.accountName, 100).length < 2) {
    throw new Error("TransactPay NGN payout requires a valid reference, kobo amount, 10-digit account, six-digit bank code and verified account name.");
  }
  return {
    payoutDetails: [{
      clientReference: input.clientReference,
      accountNumber: input.accountNumber,
      bankCode: input.bankCode,
      amount: Number((input.amountMinor / 100).toFixed(2)),
      description: clean(input.description, 160) || "QUIZARE Reward Challenge prize",
      accountName: clean(input.accountName, 100),
      creditCurrency: "NGN",
      debitCurrency: "NGN",
    }],
  };
}

export function parseTransactPayWebhook(payload: unknown): TransactPayWebhookDisposition {
  // The public TransactPay webhook documentation shows event payloads but does not
  // document a signature header/algorithm. Never elevate these payloads to trusted money state.
  if (!isRecord(payload)) return { accepted: false, reason: "INVALID_PAYLOAD" };
  const data = isRecord(payload.data) ? payload.data : isRecord(payload.Data) ? payload.Data : payload;
  const product = clean(data.productName ?? data.ProductName, 60).toLowerCase();
  const status = clean(data.status ?? data.Status, 40).toLowerCase();
  const providerReference = clean(
    data.paymentReference ?? data.PaymentReference ?? data.payoutReference ?? data.PayoutReference,
    128,
  );
  const merchantReference = clean(data.orderReference ?? data.OrderReference ?? data.clientReference, 128) || null;
  const currency = clean(data.currencyName ?? data.CurrencyName ?? data.Currency, 8).toUpperCase();
  const amountMajor = Number(product === "collection" || product === "account funding"
    ? data.orderAmount ?? data.OrderAmount ?? data.totalAmountCharged ?? data.TotalAmountCharged
    : data.amount ?? data.Amount ?? data.totalAmountCharged ?? data.TotalAmountCharged);
  if (!providerReference || !Number.isFinite(amountMajor) || amountMajor <= 0 || currency !== "NGN") {
    return { accepted: false, reason: "INVALID_PAYLOAD" };
  }
  const amountMinor = Math.round(amountMajor * 100);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return { accepted: false, reason: "INVALID_PAYLOAD" };
  if (product === "collection" || product === "account funding") {
    if (status === "successful" || status === "success") {
      return { accepted: true, verified: false, eventType: "COLLECTION_SUCCESS", providerReference, merchantReference, amountMinor, currency: "NGN" };
    }
    if (status === "failed") {
      return { accepted: true, verified: false, eventType: "COLLECTION_FAILURE", providerReference, merchantReference, amountMinor, currency: "NGN" };
    }
  }
  if (product === "payout") {
    if (status === "successful" || status === "success") {
      return { accepted: true, verified: false, eventType: "PAYOUT_SUCCESS", providerReference, merchantReference, amountMinor, currency: "NGN" };
    }
    if (status === "failed") {
      return { accepted: true, verified: false, eventType: "PAYOUT_FAILURE", providerReference, merchantReference, amountMinor, currency: "NGN" };
    }
  }
  return { accepted: false, reason: "INVALID_PAYLOAD" };
}

/** Never treat a browser redirect or unsigned webhook as proof of a settled transaction. */
export function assertTransactPayLiveMoneyDisabled(): never {
  throw Object.assign(new Error("TransactPay live funding and payout execution are disabled pending compliance, credential and webhook-verification approval."), {
    code: "TRANSACTPAY_LIVE_MONEY_DISABLED",
    status: 503,
  });
}
