import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateAccountDeletionPreflight,
  type AccountDeletionPreflightEvidence,
} from "./account-deletion-preflight.js";

const clearEvidence = (): AccountDeletionPreflightEvidence => ({
  requester: { authenticatedOwner: true, recentlyReauthenticated: true },
  inventory: {
    complete: true,
    privateDataEnumerationComplete: true,
    externalProcessorsReviewed: true,
    rewardFundingIdempotencyRecordCount: 0,
    payoutBeneficiaryRecordCount: 0,
    learningProgressRecordCount: 0,
    editorialWorkflowRecordCount: 0,
    editorialVersionRecordCount: 0,
    editorialEventRecordCount: 0,
    privateProfileRecordCount: 0,
    fairPlayCaseRecordCount: 0,
    creatorInvitationRecordCount: 0,
    opportunityBriefRecordCount: 0,
    opportunityResearchRecordCount: 0,
    opportunityOfferVersionRecordCount: 0,
    opportunityArtifactRecordCount: 0,
    opportunityReviewRecordCount: 0,
    opportunityMarketTestRecordCount: 0,
    opportunityFeedbackRecordCount: 0,
    peerReviewAssignmentRecordCount: 0,
    peerReviewSubmissionRecordCount: 0,
    artifactFileRecordCount: 0,
    aiWorkItemRecordCount: 0,
    coachConversationRecordCount: 0,
    communityPostRecordCount: 0,
    communityCommentRecordCount: 0,
    communityReportRecordCount: 0,
    communityModerationEventRecordCount: 0,
    legalHoldStatus: "CLEAR",
  },
  roles: { isLastAdministrator: false, assignedGovernanceRoleCount: 0 },
  creatorContent: { publishedQuizCount: 0, unresolvedSharedContentCount: 0 },
  participation: { activeAttemptCount: 0, openDisputeCount: 0 },
  finance: { pendingFundingCount: 0, pendingRefundCount: 0, chargebackCount: 0, unpaidRewardCount: 0, pendingPayoutCount: 0, unresolvedWinnerClaimCount: 0 },
});

describe("account deletion preflight", () => {
  it("requires complete peer review inventories before deletion can proceed", () => {
    const evidence = clearEvidence();
    evidence.inventory.peerReviewAssignmentRecordCount = null;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.equal(result.canBeginDeletion, false);
    assert.ok(result.issues.some((issue) => issue.code === "PRIVATE_DATA_INVENTORY_INCOMPLETE"));
  });

  it("requires a known owner-scoped Coach conversation inventory", () => {
    const evidence = clearEvidence();
    evidence.inventory.coachConversationRecordCount = null;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.ok(result.issues.some((issue) => issue.code === "PRIVATE_DATA_INVENTORY_INCOMPLETE"));
  });

  it("requires complete Community inventories and review of published member content", () => {
    const missing = clearEvidence();
    missing.inventory.communityReportRecordCount = null;
    assert.equal(evaluateAccountDeletionPreflight(missing).status, "REVIEW_REQUIRED");
    const shared = clearEvidence();
    shared.creatorContent.unresolvedSharedContentCount = 1;
    assert.equal(evaluateAccountDeletionPreflight(shared).status, "REVIEW_REQUIRED");
  });

  it("returns READY only when every dependency inventory is complete and clear", () => {
    const result = evaluateAccountDeletionPreflight(clearEvidence());
    assert.equal(result.status, "READY");
    assert.equal(result.canBeginDeletion, true);
    assert.deepEqual(result.issues, []);
  });

  it("blocks unauthenticated or non-recently-reauthenticated requests", () => {
    const evidence = clearEvidence();
    evidence.requester.authenticatedOwner = false;
    evidence.requester.recentlyReauthenticated = false;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "BLOCKED");
    assert.equal(result.canBeginDeletion, false);
    assert.deepEqual(result.issues.map((issue) => issue.code), [
      "AUTHENTICATED_OWNER_REQUIRED",
      "RECENT_REAUTHENTICATION_REQUIRED",
    ]);
  });

  it("blocks deletion of the last administrator", () => {
    const evidence = clearEvidence();
    evidence.roles.isLastAdministrator = true;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "BLOCKED");
    assert.ok(result.issues.some((issue) => issue.code === "LAST_ADMINISTRATOR"));
  });

  it("requires review and transfer for assigned governance roles", () => {
    const evidence = clearEvidence();
    evidence.roles.assignedGovernanceRoleCount = 2;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.equal(result.canBeginDeletion, false);
    assert.ok(result.issues.some((issue) => issue.code === "GOVERNANCE_ROLE_TRANSFER_REQUIRED" && issue.count === 2));
  });

  it("requires review for creator-owned shared content instead of deleting it", () => {
    const evidence = clearEvidence();
    evidence.creatorContent.publishedQuizCount = 1;
    evidence.creatorContent.unresolvedSharedContentCount = 3;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.equal(result.canBeginDeletion, false);
    assert.equal(result.issues.filter((issue) => issue.code === "CREATOR_CONTENT_REVIEW_REQUIRED").length, 2);
  });

  it("blocks while attempts or disputes remain open", () => {
    const evidence = clearEvidence();
    evidence.participation.activeAttemptCount = 1;
    evidence.participation.openDisputeCount = 2;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "BLOCKED");
    assert.ok(result.issues.some((issue) => issue.code === "ACTIVE_ATTEMPTS_MUST_CLOSE"));
    assert.ok(result.issues.some((issue) => issue.code === "OPEN_DISPUTES_MUST_RESOLVE"));
  });

  it("blocks unresolved refunds, chargebacks, rewards and payouts", () => {
    const evidence = clearEvidence();
    evidence.finance.pendingRefundCount = 1;
    evidence.finance.chargebackCount = 1;
    evidence.finance.unpaidRewardCount = 1;
    evidence.finance.pendingPayoutCount = 1;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "BLOCKED");
    assert.ok(result.issues.some((issue) => issue.code === "FINANCIAL_OBLIGATIONS_MUST_RESOLVE" && issue.count === 4));
  });

  it("blocks an account with a provisional winner claim until moderator review resolves it", () => {
    const evidence = clearEvidence();
    evidence.finance.unresolvedWinnerClaimCount = 1;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "BLOCKED");
    assert.ok(result.issues.some((issue) =>
      issue.code === "WINNER_CLAIMS_MUST_RESOLVE" && issue.disposition === "BLOCKER" && issue.count === 1,
    ));
  });

  it("requires review when provisional winner claim inventory is unknown", () => {
    const evidence = clearEvidence();
    evidence.finance.unresolvedWinnerClaimCount = null;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.ok(result.issues.some((issue) => issue.code === "FINANCIAL_INVENTORY_UNKNOWN"));
  });

  it("blocks known financial obligations even when another financial inventory is unknown", () => {
    const evidence = clearEvidence();
    evidence.finance.pendingPayoutCount = 1;
    evidence.finance.chargebackCount = null;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "BLOCKED");
    assert.equal(result.canBeginDeletion, false);
    assert.ok(result.issues.some((issue) =>
      issue.code === "FINANCIAL_OBLIGATIONS_MUST_RESOLVE" && issue.disposition === "BLOCKER" && issue.count === 1,
    ));
    assert.ok(result.issues.some((issue) =>
      issue.code === "FINANCIAL_INVENTORY_UNKNOWN" && issue.disposition === "REVIEW",
    ));
  });

  it("fails closed when any inventory, owner, or legal-hold signal is unknown", () => {
    const evidence = clearEvidence();
    evidence.inventory.complete = false;
    evidence.inventory.privateDataEnumerationComplete = false;
    evidence.inventory.externalProcessorsReviewed = false;
    evidence.inventory.legalHoldStatus = "UNKNOWN";
    evidence.roles.isLastAdministrator = null;
    evidence.roles.assignedGovernanceRoleCount = null;
    evidence.creatorContent.publishedQuizCount = null;
    evidence.creatorContent.unresolvedSharedContentCount = null;
    evidence.participation.activeAttemptCount = null;
    evidence.participation.openDisputeCount = null;
    evidence.finance.pendingPayoutCount = null;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.equal(result.canBeginDeletion, false);
    assert.ok(result.issues.length >= 10);
  });

  it("requires known private reward-record counts even when other inventory flags claim completeness", () => {
    const evidence = clearEvidence();
    evidence.inventory.rewardFundingIdempotencyRecordCount = null;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.ok(result.issues.some((issue) => issue.code === "PRIVATE_DATA_INVENTORY_INCOMPLETE"));
  });

  it("rejects invalid negative or unsafe counts by requiring review", () => {
    const evidence = clearEvidence();
    evidence.participation.activeAttemptCount = -1;
    evidence.finance.pendingRefundCount = Number.MAX_SAFE_INTEGER + 1;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.ok(result.issues.some((issue) => issue.code === "ACTIVE_ATTEMPT_INVENTORY_UNKNOWN"));
    assert.ok(result.issues.some((issue) => issue.code === "FINANCIAL_INVENTORY_UNKNOWN"));
  });

  it("requires a known owner-scoped Learn progress count", () => {
    const evidence = clearEvidence();
    evidence.inventory.learningProgressRecordCount = null;
    const result = evaluateAccountDeletionPreflight(evidence);
    assert.equal(result.status, "REVIEW_REQUIRED");
    assert.ok(result.issues.some((issue) => issue.code === "PRIVATE_DATA_INVENTORY_INCOMPLETE"));
  });
});


it("requires editorial drafts, reviewed versions and audit events to be inventoried and transferred", () => {
  const evidence = clearEvidence();
  evidence.inventory.editorialWorkflowRecordCount = 1;
  evidence.inventory.editorialVersionRecordCount = 2;
  evidence.inventory.editorialEventRecordCount = 3;
  const result = evaluateAccountDeletionPreflight(evidence);
  assert.equal(result.canBeginDeletion, false);
  assert.ok(result.issues.some((issue) => issue.code === "CREATOR_CONTENT_REVIEW_REQUIRED" && issue.count === 6));
});
