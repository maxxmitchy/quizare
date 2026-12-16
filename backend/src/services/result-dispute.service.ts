import {
  isIndependentDisputeReviewer,
  isValidRewardEvidenceReference,
} from "../domain/reward-governance.js";
import {
  RESULT_DISPUTE_TYPES,
  type DecideResultDisputeCommand,
  type DisputeDecisionOutcome,
  type DisputeWriteOutcome,
  type ResultDisputeRepository,
  type ResultDisputeType,
  type SubmitResultDisputeCommand,
} from "../repositories/result-dispute.repository.js";

export class ResultDisputeServiceError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "ResultDisputeServiceError";
  }
}

export type ResultDisputeAccess = {
  isAdministrator: boolean;
  isVerifiedEmail: boolean;
};

export class ResultDisputeService {
  constructor(private readonly repository: ResultDisputeRepository) {}

  async submit(command: SubmitResultDisputeCommand): Promise<DisputeWriteOutcome> {
    const quizId = command.quizId.trim();
    const submittedBy = command.submittedBy.trim();
    const reason = command.reason.trim();
    if (!Array.isArray(command.evidenceReferences) || command.evidenceReferences.length > 5
      || command.evidenceReferences.some((value) => !isValidRewardEvidenceReference(value))) {
      throw new ResultDisputeServiceError("Provide up to five valid opaque evidence references. URLs and file contents are not accepted.", "INVALID_EVIDENCE_REFERENCE", 400);
    }
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(quizId) || !submittedBy
      || !RESULT_DISPUTE_TYPES.includes(command.type)
      || reason.length < 20 || reason.length > 2000
      || (command.attemptId !== undefined && !/^[A-Za-z0-9_-]{1,100}$/.test(command.attemptId))
      || (command.appealOf !== undefined && !/^dispute_[a-f0-9]{48}$/.test(command.appealOf))) {
      throw new ResultDisputeServiceError("Provide a valid challenge, dispute category and reason.", "INVALID_DISPUTE", 400);
    }
    if (!command.appealOf && ["RESULT", "FAIRPLAY"].includes(command.type) && !command.attemptId) {
      throw new ResultDisputeServiceError("Select the participant attempt this result or FairPlay dispute concerns.", "ATTEMPT_REQUIRED_FOR_DISPUTE", 400);
    }
    return this.repository.submit({ ...command, quizId, submittedBy, reason, evidenceReferences: [...command.evidenceReferences] });
  }

  async decide(command: DecideResultDisputeCommand, access: ResultDisputeAccess): Promise<DisputeDecisionOutcome> {
    if (!access.isVerifiedEmail) {
      throw new ResultDisputeServiceError("A verified email address is required.", "VERIFIED_EMAIL_REQUIRED", 403);
    }
    if (!access.isAdministrator) {
      throw new ResultDisputeServiceError("Administrator access is required to decide disputes.", "ADMIN_REQUIRED", 403);
    }
    if (!/^dispute_[a-f0-9]{48}$/.test(command.disputeId)
      || !command.actorId.trim() || !command.actorName.trim()
      || !["UPHELD", "OVERTURNED", "DISMISSED"].includes(command.outcome)
      || command.note.trim().length < 12 || command.note.length > 1000) {
      throw new ResultDisputeServiceError("Choose a valid decision and provide at least 12 characters explaining it.", "INVALID_DISPUTE_DECISION", 400);
    }
    return this.repository.decide({ ...command, actorName: command.actorName.trim(), note: command.note.trim() });
  }

  listMine(quizId: string, submittedBy: string): Promise<import("../repositories/result-dispute.repository.js").ResultDisputeRecord[]> {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(quizId) || !submittedBy.trim()) {
      throw new ResultDisputeServiceError("A valid challenge reference is required.", "INVALID_QUIZ_REFERENCE", 400);
    }
    return this.repository.listMine(quizId, submittedBy, 25);
  }

  listForReview(access: ResultDisputeAccess, limit = 50, cursor?: string) {
    if (!access.isVerifiedEmail) throw new ResultDisputeServiceError("A verified email address is required.", "VERIFIED_EMAIL_REQUIRED", 403);
    if (!access.isAdministrator) throw new ResultDisputeServiceError("Administrator access is required.", "ADMIN_REQUIRED", 403);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100
      || (cursor !== undefined && !/^dispute_[a-f0-9]{48}$/.test(cursor))) {
      throw new ResultDisputeServiceError("The dispute queue page is invalid.", "INVALID_DISPUTE_CURSOR", 400);
    }
    return this.repository.listForReview(limit, cursor);
  }
}

export function isDisputeReviewerIndependent(input: {
  actorId: string; submittedBy: string; creatorId?: string; reviewerId?: string;
  moderatorId?: string; originalDecisionBy?: string;
}): boolean {
  return isIndependentDisputeReviewer(input);
}
