/**
 * UPSHIFT independent artifact review domain.
 *
 * This module defines the trust boundary for a future reviewer workflow. It
 * deliberately separates reviewer assignments from owner-authored self-review.
 * Persistence and authorization must still be enforced by the trusted API.
 */
export type PeerReviewStatus = "invited" | "accepted" | "declined" | "submitted" | "revoked" | "expired";
export type PeerReviewDecision = "accepted" | "changes_requested";

export interface PeerReviewAssignmentInput {
  artifactId: string;
  reviewerUid: string;
  expiresAtMs: number;
  consentToLimitedArtifactAccess: true;
}

export interface PeerReviewAssignment extends PeerReviewAssignmentInput {
  id: string;
  ownerUid: string;
  status: PeerReviewStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PeerReviewSubmissionInput {
  decision: PeerReviewDecision;
  summary: string;
  criteria: Array<{
    name: string;
    result: "pass" | "needs_work" | "not_applicable";
    notes: string;
  }>;
  unsupportedClaims: string[];
}

export interface PeerReviewSubmission extends PeerReviewSubmissionInput {
  id: string;
  assignmentId: string;
  artifactId: string;
  ownerUid: string;
  reviewerUid: string;
  submittedAtMs: number;
  provenance: "independent_reviewer";
}

export type PeerReviewValidation<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
const isTimestamp = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const cleanText = (value: unknown, min: number, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length >= min && text.length <= max ? text : null;
};
const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));

export function validatePeerReviewAssignment(
  input: unknown,
  ownerUid: string,
  nowMs: number,
): PeerReviewValidation<PeerReviewAssignmentInput> {
  if (!isRecord(input) || !only(input, ["artifactId", "reviewerUid", "expiresAtMs", "consentToLimitedArtifactAccess"])) {
    return { ok: false, message: "Provide a reviewer assignment without system fields." };
  }
  if (!isId(ownerUid) || !isId(input.artifactId) || !isId(input.reviewerUid) ||
      input.reviewerUid === ownerUid || !isTimestamp(nowMs) || !isTimestamp(input.expiresAtMs) ||
      input.expiresAtMs <= nowMs || input.expiresAtMs > nowMs + 30 * 24 * 60 * 60 * 1000 ||
      input.consentToLimitedArtifactAccess !== true) {
    return { ok: false, message: "Reviewer, consent or assignment expiry is invalid." };
  }
  return {
    ok: true,
    value: {
      artifactId: input.artifactId,
      reviewerUid: input.reviewerUid,
      expiresAtMs: input.expiresAtMs,
      consentToLimitedArtifactAccess: true,
    },
  };
}

export function validatePeerReviewSubmission(
  input: unknown,
): PeerReviewValidation<PeerReviewSubmissionInput> {
  if (!isRecord(input) || !only(input, ["decision", "summary", "criteria", "unsupportedClaims"]) ||
      !Array.isArray(input.criteria) || input.criteria.length < 1 || input.criteria.length > 12 ||
      !Array.isArray(input.unsupportedClaims) || input.unsupportedClaims.length > 20) {
    return { ok: false, message: "Provide a bounded independent review." };
  }
  const summary = cleanText(input.summary, 5, 1600);
  if (!summary || (input.decision !== "accepted" && input.decision !== "changes_requested")) {
    return { ok: false, message: "Review decision or summary is invalid." };
  }
  const criteria: PeerReviewSubmissionInput["criteria"] = [];
  for (const item of input.criteria) {
    if (!isRecord(item) || !only(item, ["name", "result", "notes"])) {
      return { ok: false, message: "Review criteria contain unsupported fields." };
    }
    const name = cleanText(item.name, 2, 100);
    const notes = cleanText(item.notes, 0, 400);
    if (!name || notes === null ||
        !["pass", "needs_work", "not_applicable"].includes(String(item.result))) {
      return { ok: false, message: "A review criterion is invalid." };
    }
    criteria.push({ name, result: item.result as "pass" | "needs_work" | "not_applicable", notes });
  }
  const unsupportedClaims: string[] = [];
  for (const claim of input.unsupportedClaims) {
    const value = cleanText(claim, 1, 300);
    if (!value) return { ok: false, message: "Unsupported claims must be bounded text." };
    if (!unsupportedClaims.includes(value)) unsupportedClaims.push(value);
  }
  return {
    ok: true,
    value: { decision: input.decision, summary, criteria, unsupportedClaims },
  };
}

export function transitionPeerReview(
  assignment: PeerReviewAssignment,
  actorUid: string,
  action: "accept" | "decline" | "submit" | "revoke",
  nowMs: number,
): PeerReviewValidation<PeerReviewStatus> {
  if (!isId(actorUid) || !isTimestamp(nowMs)) {
    return { ok: false, message: "A valid authenticated actor and timestamp are required." };
  }
  if (assignment.status === "invited" && nowMs >= assignment.expiresAtMs) {
    return { ok: true, value: "expired" };
  }
  if (action === "revoke" && actorUid === assignment.ownerUid &&
      ["invited", "accepted"].includes(assignment.status)) {
    return { ok: true, value: "revoked" };
  }
  if (actorUid !== assignment.reviewerUid) {
    return { ok: false, message: "Only the assigned reviewer may respond to this invitation." };
  }
  if (assignment.status === "invited" && action === "accept") return { ok: true, value: "accepted" };
  if (assignment.status === "invited" && action === "decline") return { ok: true, value: "declined" };
  if (assignment.status === "accepted" && action === "submit" && nowMs < assignment.expiresAtMs) {
    return { ok: true, value: "submitted" };
  }
  return { ok: false, message: "That independent-review transition is not allowed." };
}
