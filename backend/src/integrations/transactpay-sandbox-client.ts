import {
  buildTransactPayOrderPayload,
  buildTransactPayPayoutPayload,
  encryptTransactPayPayload,
  loadTransactPayEnvironment,
  type TransactPayOrderInput,
  type TransactPayPayoutInput,
} from "../domain/transactpay.js";

type FetchLike = typeof fetch;
type JsonRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is JsonRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textValue = (value: unknown, max = 300): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function findCheckoutUrl(value: unknown, depth = 0): string | null {
  if (depth > 4 || !isRecord(value)) return null;
  for (const key of ["paymentUrl", "checkoutUrl", "redirectUrl", "paymentLink", "url"]) {
    const candidate = textValue(value[key], 1000);
    if (candidate) {
      try {
        const url = new URL(candidate);
        if (url.protocol === "https:") return url.toString();
      } catch {
        // Continue through the documented envelope without trusting malformed URLs.
      }
    }
  }
  for (const key of ["data", "result", "payment", "links"]) {
    const nested = value[key];
    const found = findCheckoutUrl(nested, depth + 1);
    if (found) return found;
  }
  return null;
}

function requireSuccessEnvelope(value: unknown, acceptedStatusCodes: string[] = ["00"]): JsonRecord {
  if (!isRecord(value)) throw new Error("TransactPay returned an invalid response envelope.");
  const status = textValue(value.status, 40).toLowerCase();
  const statusCode = textValue(value.statusCode, 12);
  if (value.status === false || status === "false" || status === "failed" || (status && status !== "success") || (statusCode && !acceptedStatusCodes.includes(statusCode))) {
    throw new Error("TransactPay rejected the sandbox request.");
  }
  return value;
}

export class TransactPaySandboxClient {
  private readonly config;
  private readonly fetcher: FetchLike;

  constructor(env: NodeJS.ProcessEnv, fetcher: FetchLike = fetch) {
    this.config = loadTransactPayEnvironment(env);
    this.fetcher = fetcher;
    if (this.config.mode !== "sandbox") {
      throw new Error("Only TransactPay sandbox mode is supported by this client.");
    }
  }

  private requireEnabled(): void {
    if (!this.config.enabled) throw new Error("TransactPay sandbox adapter is disabled. Set TRANSACTPAY_ENABLED=true to enable sandbox requests.");
    if (!this.config.publicApiKey) throw new Error("TRANSACTPAY_PUBLIC_KEY is required for sandbox requests.");
  }

  async createCheckout(input: TransactPayOrderInput): Promise<{
    reference: string;
    checkoutUrl: string;
    providerResponse: JsonRecord;
  }> {
    this.requireEnabled();
    if (!this.config.encryptionPublicKeyPem) throw new Error("TRANSACTPAY_ENCRYPTION_PUBLIC_KEY is required for encrypted order creation.");
    const payload = buildTransactPayOrderPayload(input);
    const encrypted = encryptTransactPayPayload(payload, this.config.encryptionPublicKeyPem);
    const response = await this.fetcher(`${this.config.apiBaseUrl}/payment/order/create`, {
      method: "POST",
      headers: { "api-key": this.config.publicApiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ data: encrypted }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`TransactPay sandbox order request failed with HTTP ${response.status}.`);
    const envelope = requireSuccessEnvelope(await response.json(), ["00", "01"]);
    const checkoutUrl = findCheckoutUrl(envelope);
    if (!checkoutUrl) throw new Error("TransactPay order was created but its hosted checkout URL could not be identified. Reconcile the provider order before retrying.");
    return { reference: input.reference, checkoutUrl, providerResponse: envelope };
  }

  async verifyFundingOrder(reference: string): Promise<{
    reference: string;
    processorReference: string | null;
    status: "INITIATED" | "PAID" | "FAILED" | "UNKNOWN";
    amountMinor: number | null;
    currency: string | null;
    providerResponse: JsonRecord;
  }> {
    this.requireEnabled();
    if (!this.config.encryptionPublicKeyPem) throw new Error("TRANSACTPAY_ENCRYPTION_PUBLIC_KEY is required for order status verification.");
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(reference)) throw new Error("A valid TransactPay order reference is required.");
    const encrypted = encryptTransactPayPayload({ reference }, this.config.encryptionPublicKeyPem);
    const response = await this.fetcher(`${this.config.apiBaseUrl}/payment/order/status`, {
      method: "POST",
      headers: { "api-key": this.config.publicApiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ data: encrypted }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`TransactPay sandbox order verification failed with HTTP ${response.status}.`);
    const envelope = requireSuccessEnvelope(await response.json(), ["00", "01"]);
    const root = isRecord(envelope.data) ? envelope.data : {};
    const data = isRecord(root.order) ? root.order : root;
    const providerStatus = textValue(data.status, 40).toLowerCase();
    const amount = Number(data.amount);
    const amountMinor = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : null;
    return {
      reference: textValue(data.reference, 128),
      processorReference: textValue(data.processorReference, 128) || null,
      status: providerStatus === "successful" || providerStatus === "success"
        ? "PAID"
        : providerStatus === "failed" ? "FAILED"
          : providerStatus === "initiated" || providerStatus === "pending" ? "INITIATED" : "UNKNOWN",
      amountMinor,
      currency: textValue(data.currency, 8).toUpperCase() || null,
      providerResponse: envelope,
    };
  }

  async verifyPayoutBeneficiary(input: {
    accountNumber: string;
    bankCode: string;
  }): Promise<{ accountNumber: string; bankCode: string; accountName: string }> {
    this.requireEnabled();
    if (!this.config.encryptionPublicKeyPem) throw new Error("TRANSACTPAY_ENCRYPTION_PUBLIC_KEY is required for account name enquiry.");
    if (!/^\d{10}$/.test(input.accountNumber) || !/^\d{6}$/.test(input.bankCode)) {
      throw new Error("A 10-digit Nigerian account number and six-digit bank code are required.");
    }
    const encrypted = encryptTransactPayPayload({
      accountNumber: input.accountNumber,
      bankCode: input.bankCode,
    }, this.config.encryptionPublicKeyPem);
    const response = await this.fetcher(`${this.config.apiBaseUrl}/payout/name-enquiry`, {
      method: "POST",
      headers: {
        "api-key": this.config.publicApiKey,
        encryption: "RSA",
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ data: encrypted }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`TransactPay sandbox beneficiary enquiry failed with HTTP ${response.status}.`);
    const envelope = requireSuccessEnvelope(await response.json(), ["00", "01"]);
    const data = isRecord(envelope.data) ? envelope.data : envelope;
    const accountName = textValue(data.accountName, 100);
    const accountNumber = textValue(data.accountNumber, 10);
    const bankCode = textValue(data.bankCode, 6);
    if (!accountName || accountNumber !== input.accountNumber || bankCode !== input.bankCode) {
      throw new Error("TransactPay beneficiary enquiry did not return a matching verified account.");
    }
    return { accountNumber, bankCode, accountName };
  }

  async requestRefund(input: {
    originalProviderReference: string;
    amountMinor: number;
    currency: "NGN";
    reason: string;
  }): Promise<{
    originalProviderReference: string;
    refundReference: string | null;
    status: "REFUND_PENDING";
    providerResponse: JsonRecord;
  }> {
    this.requireEnabled();
    if (!this.config.secretApiKey) throw new Error("TRANSACTPAY_SECRET_KEY is required for refund requests.");
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(input.originalProviderReference)
      || !Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0
      || input.currency !== "NGN" || !textValue(input.reason, 120)) {
      throw new Error("A valid original transaction reference, NGN amount and refund reason are required.");
    }
    const response = await this.fetcher(`${this.config.apiBaseUrl}/payment/order/refund`, {
      method: "POST",
      headers: { "api-key": this.config.secretApiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        reference: input.originalProviderReference,
        Reason: textValue(input.reason, 120),
        Amount: (input.amountMinor / 100).toFixed(2),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`TransactPay sandbox refund request failed with HTTP ${response.status}.`);
    const envelope = requireSuccessEnvelope(await response.json(), ["00", "01"]);
    const data = isRecord(envelope.data) ? envelope.data : {};
    const transaction = isRecord(data.transaction) ? data.transaction : {};
    const status = textValue(data.status, 40).toLowerCase();
    if (status && !["pending", "processing", "queued"].includes(status)) {
      throw new Error("TransactPay returned an unexpected refund state. Reconcile the refund before retrying.");
    }
    return {
      originalProviderReference: input.originalProviderReference,
      refundReference: textValue(transaction.reference, 128) || null,
      status: "REFUND_PENDING",
      providerResponse: envelope,
    };
  }

  async initiatePayout(input: TransactPayPayoutInput): Promise<{
    clientReference: string;
    payoutReference: string | null;
    batchReference: string | null;
    status: "PROCESSING";
    providerResponse: JsonRecord;
  }> {
    this.requireEnabled();
    const payload = buildTransactPayPayoutPayload(input);
    const response = await this.fetcher(`${this.config.apiBaseUrl}/payout/initiate`, {
      method: "POST",
      headers: { "api-key": this.config.publicApiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`TransactPay sandbox payout request failed with HTTP ${response.status}.`);
    const envelope = requireSuccessEnvelope(await response.json());
    const data = Array.isArray(envelope.data) && isRecord(envelope.data[0]) ? envelope.data[0] : {};
    const payoutReference = textValue(data.payoutReference, 128) || null;
    const batchReference = textValue(envelope.batchReference, 128) || null;
    if (!payoutReference && !batchReference) {
      throw new Error("TransactPay accepted no identifiable payout reference. Reconcile the sandbox request before retrying.");
    }
    // Provider acceptance means queued/processing, never settled/paid.
    return { clientReference: input.clientReference, payoutReference, batchReference, status: "PROCESSING", providerResponse: envelope };
  }

  async requeryPayout(clientReference: string): Promise<{
    clientReference: string | null;
    providerReference: string | null;
    amountMinor: number | null;
    currency: string | null;
    status: "PROCESSING" | "PAID" | "FAILED" | "UNKNOWN";
    providerResponse: JsonRecord;
  }> {
    this.requireEnabled();
    if (!this.config.secretApiKey) throw new Error("TRANSACTPAY_SECRET_KEY is required for payout status requery.");
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(clientReference)) throw new Error("A valid TransactPay client reference is required.");
    const url = new URL(`${this.config.apiBaseUrl}/payout/requery`);
    url.searchParams.set("clientReference", clientReference);
    const response = await this.fetcher(url.toString(), {
      method: "GET",
      headers: { "api-key": this.config.secretApiKey, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`TransactPay sandbox payout requery failed with HTTP ${response.status}.`);
    const envelope = requireSuccessEnvelope(await response.json());
    const data = isRecord(envelope.data) ? envelope.data : {};
    const status = textValue(data.status ?? data.Status, 40).toLowerCase();
    const amountMajor = Number(data.amount ?? data.Amount);
    const amountMinor = Number.isFinite(amountMajor) && amountMajor > 0 ? Math.round(amountMajor * 100) : null;
    const returnedClientReference = textValue(data.clientReference ?? data.ClientReference ?? data.reference ?? data.Reference, 128) || null;
    const providerReference = textValue(data.providerReference ?? data.ProviderReference ?? data.payoutReference ?? data.PayoutReference, 128) || null;
    const currency = textValue(data.currency ?? data.Currency, 8).toUpperCase() || null;
    const hasExactSettlementFields = !!returnedClientReference && !!providerReference
      && amountMinor !== null && currency === "NGN";
    const normalized = !hasExactSettlementFields ? "UNKNOWN"
      : status === "successful" || status === "success" ? "PAID"
        : status === "failed" ? "FAILED"
          : status === "pending" || status === "processing" ? "PROCESSING" : "UNKNOWN";
    return {
      // Never echo the request value as if it came from TransactPay. Settlement fields
      // must be present in the provider response before a terminal status is trusted.
      clientReference: returnedClientReference,
      providerReference,
      amountMinor,
      currency,
      status: normalized,
      providerResponse: envelope,
    };
  }
}
