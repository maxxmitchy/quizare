/**
 * UPSHIFT Opportunity & Offer Core domain.
 *
 * Pure contracts and validation only. Records are user-owned; research is
 * provenance-bearing, offers are append-only versions, and feedback is
 * user-reported rather than a claim of independently verified demand.
 */
export type OpportunityStatus = "draft" | "researching" | "qualified" | "parked" | "closed";
export type ResearchSourceType = "public_url" | "customer_interview" | "first_party_data" | "observation" | "document" | "other";
export type ArtifactKind = "sample" | "proposal" | "process" | "worksheet" | "report" | "other";
export type ArtifactReviewStatus = "not_reviewed" | "changes_requested" | "accepted";
export type MarketTestStatus = "planned" | "in_progress" | "completed" | "cancelled";
export type MarketFeedbackType = "positive" | "negative" | "mixed" | "no_response" | "meeting" | "proposal_requested" | "paid_commitment" | "other";

export interface OpportunityBriefInput {
  title: string;
  audience: string;
  problem: string;
  desiredOutcome: string;
  context?: string;
  linkedGoalId?: string;
}
export interface OpportunityBrief extends OpportunityBriefInput {
  id: string; uid: string; status: OpportunityStatus; createdAtMs: number; updatedAtMs: number;
}
export interface ResearchEvidenceInput {
  sourceType: ResearchSourceType;
  title: string;
  sourceUrl?: string;
  publisher?: string;
  capturedAtMs: number;
  summary: string;
  findings: string[];
  limitations: string[];
}
export interface ResearchEvidence extends ResearchEvidenceInput {
  id: string; uid: string; opportunityId: string; createdAtMs: number;
}
export interface PricingHypothesis {
  amountMinor?: number;
  currency?: string;
  basis: string;
  assumptions: string[];
}
export interface OfferVersionInput {
  buyer: string;
  problem: string;
  outcome: string;
  scope: string;
  exclusions: string[];
  deliverables: string[];
  method: string;
  timeframe: string;
  capacity: string;
  pricingHypothesis: PricingHypothesis;
  proofReferences: string[];
}
export interface OfferVersion extends OfferVersionInput {
  id: string; uid: string; opportunityId: string; version: number; createdAtMs: number;
}
export interface SampleArtifactInput {
  offerVersionId: string;
  title: string;
  kind: ArtifactKind;
  summary: string;
  storageRef: string;
  evidenceReferences: string[];
}
export interface SampleArtifact extends SampleArtifactInput {
  id: string; uid: string; opportunityId: string; reviewStatus: ArtifactReviewStatus;
  createdAtMs: number; updatedAtMs: number;
}
export interface ArtifactReviewInput {
  artifactId: string;
  offerVersionId: string;
  reviewerMode: "self" | "peer";
  decision: "accepted" | "changes_requested";
  summary: string;
  criteria: Array<{ name: string; result: "pass" | "needs_work" | "not_applicable"; notes: string }>;
  unsupportedClaims: string[];
}
export interface ArtifactReview extends ArtifactReviewInput {
  id: string; uid: string; opportunityId: string; createdAtMs: number;
}
export interface MarketTestInput {
  offerVersionId: string;
  hypothesis: string;
  audience: string;
  channel: "direct_conversation" | "email" | "community" | "event" | "survey" | "other";
  plannedStartAtMs: number;
  plannedEndAtMs: number;
  successSignal: string;
}
export interface MarketTest extends MarketTestInput {
  id: string; uid: string; opportunityId: string; status: MarketTestStatus;
  createdAtMs: number; updatedAtMs: number;
}
export interface MarketFeedbackInput {
  feedbackType: MarketFeedbackType;
  summary: string;
  collectedAtMs: number;
  evidenceReferences: string[];
}
export interface MarketFeedback extends MarketFeedbackInput {
  id: string; uid: string; opportunityId: string; marketTestId: string; createdAtMs: number;
}
export interface OpportunityEvidence {
  sourceSystem: "upshift";
  resourceType: "research" | "offer_version" | "sample_artifact" | "artifact_review" | "market_test" | "market_feedback";
  resourceId: string;
  label: string;
  provenance: "system_recorded" | "user_reported";
  verification: "not_independently_verified";
}
export interface OpportunityWorkspace {
  opportunity: OpportunityBrief;
  research: ResearchEvidence[];
  offerVersions: OfferVersion[];
  artifacts: SampleArtifact[];
  reviews: ArtifactReview[];
  marketTests: MarketTest[];
  feedback: MarketFeedback[];
  evidence: OpportunityEvidence[];
}
export type OpportunityValidation<T> = { ok: true; value: T } | { ok: false; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const text = (value: unknown, min: number, max: number): string | null => {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length >= min && result.length <= max ? result : null;
};
const optionalText = (value: unknown, max: number): string | undefined | null => {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length <= max ? result || undefined : null;
};
const list = (value: unknown, maxItems: number, maxLength: number): string[] | null => {
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const result: string[] = [];
  for (const item of value) {
    const entry = text(item, 1, maxLength);
    if (!entry) return null;
    if (!result.includes(entry)) result.push(entry);
  }
  return result;
};
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const oneOf = <T extends readonly string[]>(value: unknown, values: T): value is T[number] =>
  typeof value === "string" && values.includes(value);
const validHttpUrl = (value: string) => {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:"; }
  catch { return false; }
};
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);

export function validateOpportunityBrief(input: unknown): OpportunityValidation<OpportunityBriefInput> {
  const keys = ["title", "audience", "problem", "desiredOutcome", "context", "linkedGoalId"] as const;
  if (!isRecord(input) || !only(input, keys)) return { ok: false, message: "Provide an opportunity brief without system fields." };
  const title = text(input.title, 3, 120);
  const audience = text(input.audience, 3, 500);
  const problem = text(input.problem, 5, 1200);
  const desiredOutcome = text(input.desiredOutcome, 5, 1200);
  const context = optionalText(input.context, 2000);
  if (!title || !audience || !problem || !desiredOutcome || context === null ||
      (input.linkedGoalId !== undefined && !validId(input.linkedGoalId))) {
    return { ok: false, message: "Opportunity title, audience, problem or outcome is invalid." };
  }
  return { ok: true, value: { title, audience, problem, desiredOutcome, ...(context ? { context } : {}),
    ...(typeof input.linkedGoalId === "string" ? { linkedGoalId: input.linkedGoalId } : {}) } };
}

export function validateOpportunityStatus(value: unknown): OpportunityValidation<OpportunityStatus> {
  return oneOf(value, ["draft", "researching", "qualified", "parked", "closed"] as const)
    ? { ok: true, value } : { ok: false, message: "Opportunity status is invalid." };
}

export function validateResearchEvidence(input: unknown): OpportunityValidation<ResearchEvidenceInput> {
  const keys = ["sourceType", "title", "sourceUrl", "publisher", "capturedAtMs", "summary", "findings", "limitations"] as const;
  if (!isRecord(input) || !only(input, keys)) return { ok: false, message: "Provide research evidence without owner or system fields." };
  const sourceType = input.sourceType;
  const title = text(input.title, 3, 160);
  const sourceUrl = optionalText(input.sourceUrl, 1000);
  const publisher = optionalText(input.publisher, 160);
  const summary = text(input.summary, 10, 2000);
  const findings = list(input.findings, 12, 400);
  const limitations = list(input.limitations, 12, 400);
  if (!oneOf(sourceType, ["public_url", "customer_interview", "first_party_data", "observation", "document", "other"] as const) ||
      !title || sourceUrl === null || publisher === null || !integer(input.capturedAtMs) || !summary || !findings || findings.length === 0 ||
      !limitations || (sourceUrl && !validHttpUrl(sourceUrl)) ||
      (sourceType === "public_url" && !sourceUrl)) {
    return { ok: false, message: "Research source, capture date, findings or limitations are invalid." };
  }
  return { ok: true, value: { sourceType, title, capturedAtMs: input.capturedAtMs, summary, findings, limitations,
    ...(sourceUrl ? { sourceUrl } : {}), ...(publisher ? { publisher } : {}) } };
}

export function validateOfferVersion(input: unknown): OpportunityValidation<OfferVersionInput> {
  const keys = ["buyer", "problem", "outcome", "scope", "exclusions", "deliverables", "method", "timeframe", "capacity", "pricingHypothesis", "proofReferences"] as const;
  if (!isRecord(input) || !only(input, keys) || !isRecord(input.pricingHypothesis)) return { ok: false, message: "Provide a complete offer version without system fields." };
  const buyer = text(input.buyer, 3, 500), problem = text(input.problem, 5, 1200), outcome = text(input.outcome, 5, 1200);
  const scope = text(input.scope, 5, 2000), exclusions = list(input.exclusions, 20, 300);
  const deliverables = list(input.deliverables, 20, 300), method = text(input.method, 5, 1200);
  const timeframe = text(input.timeframe, 2, 160), capacity = text(input.capacity, 2, 300);
  const proofReferences = list(input.proofReferences, 20, 240);
  const price = input.pricingHypothesis;
  if (!buyer || !problem || !outcome || !scope || !exclusions || !deliverables || deliverables.length === 0 ||
      !method || !timeframe || !capacity || !proofReferences || !only(price, ["amountMinor", "currency", "basis", "assumptions"])) {
    return { ok: false, message: "Offer details, scope, deliverables or proof references are invalid." };
  }
  const basis = text(price.basis, 3, 500);
  const assumptions = list(price.assumptions, 20, 300);
  if (!basis || !assumptions || (price.amountMinor !== undefined && !integer(price.amountMinor)) ||
      (price.currency !== undefined && (typeof price.currency !== "string" || !/^[A-Z]{3,6}$/.test(price.currency))) ||
      ((price.amountMinor === undefined) !== (price.currency === undefined))) {
    return { ok: false, message: "Pricing must be a transparent hypothesis with matching amount and currency fields." };
  }
  return { ok: true, value: { buyer, problem, outcome, scope, exclusions, deliverables, method, timeframe, capacity,
    pricingHypothesis: { basis, assumptions, ...(typeof price.amountMinor === "number" ? { amountMinor: price.amountMinor } : {}),
      ...(typeof price.currency === "string" ? { currency: price.currency } : {}) }, proofReferences } };
}

export function validateSampleArtifact(input: unknown): OpportunityValidation<SampleArtifactInput> {
  const keys = ["offerVersionId", "title", "kind", "summary", "storageRef", "evidenceReferences"] as const;
  if (!isRecord(input) || !only(input, keys)) return { ok: false, message: "Provide an artifact without owner or review fields." };
  const offerVersionId = input.offerVersionId;
  const title = text(input.title, 3, 160), summary = text(input.summary, 10, 2000);
  const storageRef = text(input.storageRef, 3, 240);
  const evidenceReferences = list(input.evidenceReferences, 20, 240);
  if (!validId(offerVersionId) || !title || !summary || !storageRef || /^https?:\/\//i.test(storageRef) ||
      !oneOf(input.kind, ["sample", "proposal", "process", "worksheet", "report", "other"] as const) || !evidenceReferences) {
    return { ok: false, message: "Sample artifact details or private storage reference are invalid." };
  }
  return { ok: true, value: { offerVersionId, title, kind: input.kind, summary, storageRef, evidenceReferences } };
}

export function validateArtifactReview(input: unknown): OpportunityValidation<ArtifactReviewInput> {
  const keys = ["artifactId", "offerVersionId", "reviewerMode", "decision", "summary", "criteria", "unsupportedClaims"] as const;
  if (!isRecord(input) || !only(input, keys) || !Array.isArray(input.criteria) || input.criteria.length > 12) {
    return { ok: false, message: "Provide a bounded artifact review." };
  }
  const artifactId = input.artifactId, offerVersionId = input.offerVersionId;
  const summary = text(input.summary, 5, 1600);
  const unsupportedClaims = list(input.unsupportedClaims, 20, 300);
  const criteria: ArtifactReviewInput["criteria"] = [];
  for (const item of input.criteria) {
    if (!isRecord(item) || !only(item, ["name", "result", "notes"])) return { ok: false, message: "Review criteria contain unsupported fields." };
    const name = text(item.name, 2, 100), notes = text(item.notes, 0, 400);
    if (!name || notes === null || !oneOf(item.result, ["pass", "needs_work", "not_applicable"] as const)) return { ok: false, message: "A review criterion is invalid." };
    criteria.push({ name, result: item.result, notes });
  }
  if (!validId(artifactId) || !validId(offerVersionId) || !summary || !unsupportedClaims ||
      !oneOf(input.reviewerMode, ["self", "peer"] as const) || !oneOf(input.decision, ["accepted", "changes_requested"] as const) ||
      criteria.length === 0) return { ok: false, message: "Review decision, summary or criteria are invalid." };
  return { ok: true, value: { artifactId, offerVersionId, reviewerMode: input.reviewerMode, decision: input.decision, summary, criteria, unsupportedClaims } };
}

export function validateMarketTest(input: unknown): OpportunityValidation<MarketTestInput> {
  const keys = ["offerVersionId", "hypothesis", "audience", "channel", "plannedStartAtMs", "plannedEndAtMs", "successSignal"] as const;
  if (!isRecord(input) || !only(input, keys)) return { ok: false, message: "Provide a market test without system fields." };
  const offerVersionId = input.offerVersionId, hypothesis = text(input.hypothesis, 10, 1200);
  const audience = text(input.audience, 3, 500), successSignal = text(input.successSignal, 3, 500);
  if (!validId(offerVersionId) || !hypothesis || !audience || !successSignal ||
      !oneOf(input.channel, ["direct_conversation", "email", "community", "event", "survey", "other"] as const) ||
      !integer(input.plannedStartAtMs) || !integer(input.plannedEndAtMs) || input.plannedEndAtMs < input.plannedStartAtMs) {
    return { ok: false, message: "Market test hypothesis, channel, dates or success signal are invalid." };
  }
  return { ok: true, value: { offerVersionId, hypothesis, audience, channel: input.channel,
    plannedStartAtMs: input.plannedStartAtMs, plannedEndAtMs: input.plannedEndAtMs, successSignal } };
}

export function validateMarketFeedback(input: unknown): OpportunityValidation<MarketFeedbackInput> {
  const keys = ["feedbackType", "summary", "collectedAtMs", "evidenceReferences"] as const;
  if (!isRecord(input) || !only(input, keys)) return { ok: false, message: "Provide feedback without owner or system fields." };
  const summary = text(input.summary, 5, 1600), evidenceReferences = list(input.evidenceReferences, 20, 240);
  if (!summary || !evidenceReferences || !integer(input.collectedAtMs) ||
      !oneOf(input.feedbackType, ["positive", "negative", "mixed", "no_response", "meeting", "proposal_requested", "paid_commitment", "other"] as const)) {
    return { ok: false, message: "Market feedback details are invalid." };
  }
  return { ok: true, value: { feedbackType: input.feedbackType, summary, collectedAtMs: input.collectedAtMs, evidenceReferences } };
}
