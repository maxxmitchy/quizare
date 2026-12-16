import type {
  ResultGovernanceRepository, ResultGovernanceOutcome, ResultReviewCommand, TieBreakCommand,
} from "../repositories/result-governance.repository.js";

export class ResultGovernanceError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "ResultGovernanceError";
  }
}

export class ResultGovernanceService {
  constructor(private readonly repository: ResultGovernanceRepository) {}

  async reviewResult(command: ResultReviewCommand): Promise<ResultGovernanceOutcome> {
    if (!command.quizId.trim() || !command.attemptId.trim() || !command.actorId.trim()
      || !["CLEARED", "DISQUALIFIED"].includes(command.decision)
      || command.note.trim().length < 8 || command.note.length > 1000
      || !Number.isSafeInteger(command.expectedReviewVersion) || command.expectedReviewVersion < 0) {
      throw new ResultGovernanceError("A valid moderator, result, decision, rationale and review version are required.", "INVALID_RESULT_REVIEW", 400);
    }
    return this.repository.reviewResult({ ...command, note: command.note.trim() });
  }

  async recordTieBreak(command: TieBreakCommand): Promise<ResultGovernanceOutcome> {
    if (!command.quizId.trim() || !command.actorId.trim() || !Number.isSafeInteger(command.score) || command.score < 0
      || !Array.isArray(command.attemptIds) || command.attemptIds.length < 2 || command.attemptIds.length > 200
      || command.attemptIds.some((id) => typeof id !== "string" || !id.trim())
      || new Set(command.attemptIds).size !== command.attemptIds.length
      || command.note.trim().length < 8 || command.note.length > 1000
      || !Number.isSafeInteger(command.expectedReviewVersion) || command.expectedReviewVersion < 0) {
      throw new ResultGovernanceError("A valid tie group, moderator rationale and review version are required.", "INVALID_TIE_BREAK", 400);
    }
    return this.repository.recordTieBreak({ ...command, note: command.note.trim() });
  }
}
