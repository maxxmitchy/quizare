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
    clientReference: string;
    providerReference: string | null;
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
    const status = textValue(data.status, 40).toLowerCase();
    const normalized = status === "successful" || status === "success"
      ? "PAID"
      : status === "failed" ? "FAILED"
        : status === "pending" || status === "processing" ? "PROCESSING" : "UNKNOWN";
    return {
      clientReference,
      providerReference: textValue(data.providerReference, 128) || null,
      status: normalized,
      providerResponse: envelope,
    };
  }
}
