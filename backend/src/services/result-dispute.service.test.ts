import assert from "node:assert/strict";
import test from "node:test";
import { ResultDisputeService, ResultDisputeServiceError } from "./result-dispute.service.js";
import type { ResultDisputeRepository, SubmitResultDisputeCommand, DecideResultDisputeCommand } from "../repositories/result-dispute.repository.js";

class RecordingRepository implements ResultDisputeRepository {
  submissions: SubmitResultDisputeCommand[] = [];
  decisions: DecideResultDisputeCommand[] = [];
  async submit(command: SubmitResultDisputeCommand) {
    this.submissions.push(command);
    return { dispute: { id: "dispute_" + "a".repeat(48), quizId: command.quizId, attemptId: command.attemptId ?? null,
      submittedBy: command.submittedBy, type: command.type, status: "OPEN" as const, reason: command.reason,
      evidenceReferences: command.evidenceReferences, appealOf: command.appealOf ?? null, appealSubmittedAtMs: null,
      createdAtMs: 1, decision: null }, alreadyApplied: false };
  }
  async decide(command: DecideResultDisputeCommand) {
    this.decisions.push(command);
    return { disputeId: command.disputeId, status: "DECIDED" as const, outcome: command.outcome, alreadyApplied: false };
  }
  async listMine() { return []; }
  async listForReview() { return { disputes: [], nextCursor: null }; }
}

const valid = (): SubmitResultDisputeCommand => ({
  quizId: "quiz_1", submittedBy: "participant_1", type: "FAIRPLAY",
  attemptId: "attempt_1", reason: "I dispute the flag because the recorded evidence does not reflect my session.",
  evidenceReferences: ["evidence:one"],
});

test("dispute service validates and normalizes submissions before persistence", async () => {
  const repository = new RecordingRepository();
  const result = await new ResultDisputeService(repository).submit({ ...valid(), reason: "  I dispute the flag because the recorded evidence does not reflect my session.  " });
  assert.equal(result.dispute.status, "OPEN");
  assert.equal(repository.submissions[0]?.reason.startsWith("I dispute"), true);
});

test("dispute service rejects missing attempts for result and FairPlay disputes and unsafe evidence", async () => {
  const repository = new RecordingRepository();
  const service = new ResultDisputeService(repository);
  await assert.rejects(() => service.submit({ ...valid(), attemptId: undefined }),
    (error: unknown) => error instanceof ResultDisputeServiceError && error.code === "ATTEMPT_REQUIRED_FOR_DISPUTE");
  await assert.rejects(() => service.submit({ ...valid(), evidenceReferences: ["https://example.com/evidence"] }),
    (error: unknown) => error instanceof ResultDisputeServiceError && error.code === "INVALID_EVIDENCE_REFERENCE");
  assert.equal(repository.submissions.length, 0);
});

test("decision service requires verified administrator access and a meaningful rationale", async () => {
  const repository = new RecordingRepository();
  const service = new ResultDisputeService(repository);
  const command: DecideResultDisputeCommand = {
    disputeId: "dispute_" + "a".repeat(48), actorId: "admin_1", actorName: "Admin",
    outcome: "UPHELD", note: "The evidence supports the original decision.",
  };
  await assert.rejects(() => service.decide(command, { isAdministrator: false, isVerifiedEmail: true }),
    (error: unknown) => error instanceof ResultDisputeServiceError && error.code === "ADMIN_REQUIRED");
  await assert.rejects(() => service.decide(command, { isAdministrator: true, isVerifiedEmail: false }),
    (error: unknown) => error instanceof ResultDisputeServiceError && error.code === "VERIFIED_EMAIL_REQUIRED");
  const result = await service.decide(command, { isAdministrator: true, isVerifiedEmail: true });
  assert.equal(result.status, "DECIDED");
  assert.equal(repository.decisions.length, 1);
});
