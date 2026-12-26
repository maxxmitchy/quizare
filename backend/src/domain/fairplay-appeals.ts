import { isIndependentFairPlayAppealReviewer, isValidRewardEvidenceReference } from "./reward-governance.js";

export const FAIRPLAY_DISQUALIFICATION_APPEAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const FAIRPLAY_APPEAL_MIN_REASON_LENGTH = 20;
export const FAIRPLAY_APPEAL_MAX_REASON_LENGTH = 2000;
export const FAIRPLAY_APPEAL_DECISION_MIN_NOTE_LENGTH = 12;
export const FAIRPLAY_APPEAL_DECISION_MAX_NOTE_LENGTH = 1000;
export const FAIRPLAY_APPEAL_MAX_EVIDENCE_REFS = 5;

export const FAIRPLAY_APPEAL_OUTCOMES = [
  "UPHELD",
  "OVERTURNED_CORRECTION_REQUIRED",
  "DISMISSED",
] as const;

export type FairPlayAppealOutcome = (typeof FAIRPLAY_APPEAL_OUTCOMES)[number];
export type FairPlayAppealStatus = "SUBMITTED" | FairPlayAppealOutcome;

export interface FairPlayAppealCorrectionProcedure {
  required: boolean;
  status: "NOT_REQUIRED" | "MANUAL_CORRECTION_REQUIRED";
  mutatedFinalizedResult: false;
  mutatedFinancialLedger: false;
  guidance: string;
}

export interface FairPlayAppealDecisionRecord {
  outcome: FairPlayAppealOutcome;
  reason: string;
  reviewedBy: string;
  reviewedByName: string;
  decidedAtMs: number;
  correctionProcedure: FairPlayAppealCorrectionProcedure;
}

export interface FairPlayDisqualificationAppealRecord {
  id: string;
  attemptId: string;
  quizId: string;
  quizTitle: string;
  participantId: string;
  participantName: string;
  originalDecisionBy: string;
  originalDecisionNote: string;
  disqualifiedAtMs: number;
  deadlineAtMs: number;
  status: FairPlayAppealStatus;
  reason: string;
  evidenceReferences: string[];
  submittedAtMs: number;
  decision: FairPlayAppealDecisionRecord | null;
}

export interface FairPlayAppealValidationError {
  ok: false;
  status: number;
  code: string;
  message: string;
}

export interface FairPlayAppealSubmissionValidationSuccess {
  ok: true;
  reason: string;
  evidenceReferences: string[];
  disqualifiedAtMs: number;
  deadlineAtMs: number;
}

export type FairPlayAppealSubmissionValidation =
  | FairPlayAppealValidationError
  | FairPlayAppealSubmissionValidationSuccess;

export function buildFairPlayAppealId(attemptId: string): string {
  return `fpa_${attemptId}`;
}

export function validateFairPlayAppealSubmission(input: {
  attemptId: string;
  participantId: string;
  actorId: string;
  completionStatus: string;
  fairPlayStatus: string;
  resultFinalized: boolean;
  originalDecisionBy: string;
  disqualifiedAtMs: number | null;
  reason: unknown;
  evidenceReferences: unknown;
  alreadyAppealed: boolean;
  nowMs?: number;
}): FairPlayAppealSubmissionValidation {
  const nowMs = input.nowMs ?? Date.now();
  if (!input.attemptId || input.actorId !== input.participantId) {
    return {
      ok: false,
      status: 404,
      code: "APPEAL_NOT_FOUND",
      message: "No appealable FairPlay disqualification was found for this attempt.",
    };
  }
  if (input.alreadyAppealed) {
    return {
      ok: false,
      status: 409,
      code: "FAIRPLAY_APPEAL_ALREADY_EXISTS",
      message: "A second-stage appeal has already been submitted for this disqualification.",
    };
  }

  const isDisqualified =
    input.completionStatus === "DISQUALIFIED" &&
    (input.resultFinalized || input.fairPlayStatus === "DISQUALIFIED_BY_MODERATOR");

  if (!isDisqualified) {
    return {
      ok: false,
      status: 409,
      code: "FAIRPLAY_APPEAL_NOT_ELIGIBLE",
      message: "Only a moderator-confirmed disqualification is eligible for a second-stage FairPlay appeal.",
    };
  }

  if (!input.originalDecisionBy.trim()) {
    return {
      ok: false,
      status: 409,
      code: "FAIRPLAY_ORIGINAL_DECISION_UNATTRIBUTED",
      message: "The original disqualification decision cannot be attributed; escalate this case to platform operations.",
    };
  }

  const disqualifiedAtMs = input.disqualifiedAtMs;
  if (disqualifiedAtMs === null || !Number.isFinite(disqualifiedAtMs) || disqualifiedAtMs <= 0) {
    return {
      ok: false,
      status: 409,
      code: "FAIRPLAY_APPEAL_DEADLINE_UNAVAILABLE",
      message: "The disqualification timestamp could not be verified to compute the appeal deadline.",
    };
  }

  const deadlineAtMs = disqualifiedAtMs + FAIRPLAY_DISQUALIFICATION_APPEAL_WINDOW_MS;
  if (nowMs > deadlineAtMs) {
    return {
      ok: false,
      status: 409,
      code: "FAIRPLAY_APPEAL_EXPIRED",
      message: "The 7-day second-stage appeal window for this disqualification has closed.",
    };
  }

  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length < FAIRPLAY_APPEAL_MIN_REASON_LENGTH || reason.length > FAIRPLAY_APPEAL_MAX_REASON_LENGTH) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FAIRPLAY_APPEAL_REASON",
      message: `Explain your appeal in between ${FAIRPLAY_APPEAL_MIN_REASON_LENGTH} and ${FAIRPLAY_APPEAL_MAX_REASON_LENGTH} characters.`,
    };
  }

  const rawRefs = input.evidenceReferences === undefined ? [] : input.evidenceReferences;
  if (!Array.isArray(rawRefs) || rawRefs.length > FAIRPLAY_APPEAL_MAX_EVIDENCE_REFS) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_EVIDENCE_REFERENCE",
      message: `Provide up to ${FAIRPLAY_APPEAL_MAX_EVIDENCE_REFS} opaque evidence references.`,
    };
  }

  const normalizedRefs: string[] = [];
  const seen = new Set<string>();
  for (const ref of rawRefs) {
    if (typeof ref !== "string" || !isValidRewardEvidenceReference(ref)) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_EVIDENCE_REFERENCE",
        message: "Evidence references must be safe opaque identifiers (URLs, HTML, and raw documents are not accepted).",
      };
    }
    const trimmed = ref.trim();
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      normalizedRefs.push(trimmed);
    }
  }

  return {
    ok: true,
    reason,
    evidenceReferences: normalizedRefs,
    disqualifiedAtMs,
    deadlineAtMs,
  };
}

export interface FairPlayAppealDecisionValidationSuccess {
  ok: true;
  outcome: FairPlayAppealOutcome;
  reason: string;
  correctionProcedure: FairPlayAppealCorrectionProcedure;
}

export type FairPlayAppealDecisionValidation =
  | FairPlayAppealValidationError
  | FairPlayAppealDecisionValidationSuccess;

export function buildCorrectionProcedureForOutcome(
  outcome: FairPlayAppealOutcome,
  attemptId: string,
): FairPlayAppealCorrectionProcedure {
  if (outcome === "OVERTURNED_CORRECTION_REQUIRED") {
    return {
      required: true,
      status: "MANUAL_CORRECTION_REQUIRED",
      mutatedFinalizedResult: false,
      mutatedFinancialLedger: false,
      guidance:
        `Finalized results and financial records for attempt ${attemptId} were not altered automatically. ` +
        "Platform operations must execute the documented manual addendum/correction procedure and log a separate correction audit record.",
    };
  }
  return {
    required: false,
    status: "NOT_REQUIRED",
    mutatedFinalizedResult: false,
    mutatedFinancialLedger: false,
    guidance: "The original moderator disqualification decision stands; no result or ledger correction is required.",
  };
}

export function validateFairPlayAppealDecision(input: {
  attemptId: string;
  currentStatus: string;
  alreadyDecided: boolean;
  actorId: string;
  actorIsPlatformModerator: boolean;
  participantId: string;
  creatorId: string;
  reviewerId: string;
  originalDecisionBy: string;
  outcome: unknown;
  reason: unknown;
}): FairPlayAppealDecisionValidation {
  if (!input.actorIsPlatformModerator) {
    return {
      ok: false,
      status: 403,
      code: "PLATFORM_MODERATOR_REQUIRED",
      message: "Only an authorized platform moderator or administrator can decide a FairPlay appeal.",
    };
  }
  if (input.alreadyDecided || input.currentStatus !== "SUBMITTED") {
    return {
      ok: false,
      status: 409,
      code: "FAIRPLAY_APPEAL_ALREADY_DECIDED",
      message: "This FairPlay appeal decision is final and immutable.",
    };
  }
  if (!input.originalDecisionBy.trim()) {
    return {
      ok: false,
      status: 409,
      code: "FAIRPLAY_APPEAL_ORIGINAL_DECISION_MISSING",
      message: "The original decision-maker cannot be verified; escalate this appeal for manual reconciliation.",
    };
  }
  if (
    !isIndependentFairPlayAppealReviewer({
      actorId: input.actorId,
      creatorId: input.creatorId,
      reviewerId: input.reviewerId,
      participantId: input.participantId,
      originalDecisionBy: input.originalDecisionBy,
    })
  ) {
    return {
      ok: false,
      status: 403,
      code: "FAIRPLAY_APPEAL_REVIEW_CONFLICT",
      message:
        "A second-stage FairPlay appeal must be decided by a moderator independent of the participant, creator, assigned reviewer, and original decision-maker.",
    };
  }
  if (
    typeof input.outcome !== "string" ||
    !(FAIRPLAY_APPEAL_OUTCOMES as readonly string[]).includes(input.outcome)
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FAIRPLAY_APPEAL_OUTCOME",
      message: "Choose a valid appeal outcome (UPHELD, OVERTURNED_CORRECTION_REQUIRED, or DISMISSED).",
    };
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (
    reason.length < FAIRPLAY_APPEAL_DECISION_MIN_NOTE_LENGTH ||
    reason.length > FAIRPLAY_APPEAL_DECISION_MAX_NOTE_LENGTH
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FAIRPLAY_APPEAL_DECISION_REASON",
      message: `Provide a decision rationale between ${FAIRPLAY_APPEAL_DECISION_MIN_NOTE_LENGTH} and ${FAIRPLAY_APPEAL_DECISION_MAX_NOTE_LENGTH} characters.`,
    };
  }

  const outcome = input.outcome as FairPlayAppealOutcome;
  return {
    ok: true,
    outcome,
    reason,
    correctionProcedure: buildCorrectionProcedureForOutcome(outcome, input.attemptId),
  };
}
