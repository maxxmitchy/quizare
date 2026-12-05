export type AccountDeletionPreflightStatus = "READY" | "BLOCKED" | "REVIEW_REQUIRED";

export type AccountDeletionPreflightIssueCode =
  | "AUTHENTICATED_OWNER_REQUIRED"
  | "RECENT_REAUTHENTICATION_REQUIRED"
  | "LAST_ADMINISTRATOR"
  | "ADMINISTRATOR_STATUS_UNKNOWN"
  | "GOVERNANCE_ROLE_TRANSFER_REQUIRED"
  | "GOVERNANCE_ROLE_INVENTORY_UNKNOWN"
  | "CREATOR_CONTENT_REVIEW_REQUIRED"
  | "CREATOR_CONTENT_INVENTORY_UNKNOWN"
  | "ACTIVE_ATTEMPTS_MUST_CLOSE"
  | "ACTIVE_ATTEMPT_INVENTORY_UNKNOWN"
  | "OPEN_DISPUTES_MUST_RESOLVE"
  | "DISPUTE_INVENTORY_UNKNOWN"
  | "FINANCIAL_OBLIGATIONS_MUST_RESOLVE"
  | "WINNER_CLAIMS_MUST_RESOLVE"
  | "FINANCIAL_INVENTORY_UNKNOWN"
  | "PRIVATE_DATA_INVENTORY_INCOMPLETE"
  | "EXTERNAL_PROCESSOR_REVIEW_INCOMPLETE"
  | "LEGAL_HOLD_REQUIRES_REVIEW";

export type AccountDeletionPreflightIssue = {
  code: AccountDeletionPreflightIssueCode;
  disposition: "BLOCKER" | "REVIEW";
  count?: number;
};

export type AccountDeletionPreflightEvidence = {
  requester: {
    authenticatedOwner: boolean;
    recentlyReauthenticated: boolean;
  };
  inventory: {
    complete: boolean;
    privateDataEnumerationComplete: boolean;
    externalProcessorsReviewed: boolean;
    rewardFundingIdempotencyRecordCount: number | null;
    payoutBeneficiaryRecordCount: number | null;
    learningProgressRecordCount: number | null;
    editorialWorkflowRecordCount: number | null;
    editorialVersionRecordCount: number | null;
    editorialEventRecordCount: number | null;
    privateProfileRecordCount: number | null;
    fairPlayCaseRecordCount: number | null;
    creatorInvitationRecordCount: number | null;
    opportunityBriefRecordCount: number | null;
    opportunityResearchRecordCount: number | null;
    opportunityOfferVersionRecordCount: number | null;
    opportunityArtifactRecordCount: number | null;
    opportunityReviewRecordCount: number | null;
    opportunityMarketTestRecordCount: number | null;
    opportunityFeedbackRecordCount: number | null;
    peerReviewAssignmentRecordCount: number | null;
    peerReviewSubmissionRecordCount: number | null;
    artifactFileRecordCount: number | null;
    aiWorkItemRecordCount?: number | null;
    coachConversationRecordCount?: number | null;
    communityPostRecordCount?: number | null;
    communityCommentRecordCount?: number | null;
    communityReportRecordCount?: number | null;
    communityModerationEventRecordCount?: number | null;
    legalHoldStatus: "CLEAR" | "HELD" | "UNKNOWN";
  };
  roles: {
    isLastAdministrator: boolean | null;
    assignedGovernanceRoleCount: number | null;
  };
  creatorContent: {
    publishedQuizCount: number | null;
    unresolvedSharedContentCount: number | null;
  };
  participation: {
    activeAttemptCount: number | null;
    openDisputeCount: number | null;
  };
  finance: {
    pendingFundingCount: number | null;
    pendingRefundCount: number | null;
    chargebackCount: number | null;
    unpaidRewardCount: number | null;
    pendingPayoutCount: number | null;
    unresolvedWinnerClaimCount: number | null;
  };
};

export type AccountDeletionPreflightResult = {
  status: AccountDeletionPreflightStatus;
  canBeginDeletion: boolean;
  issues: AccountDeletionPreflightIssue[];
};

const isKnownCount = (value: number | null): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

const addUnknownCount = (
  issues: AccountDeletionPreflightIssue[],
  code: AccountDeletionPreflightIssueCode,
  value: number | null,
) => {
  if (!isKnownCount(value)) issues.push({ code, disposition: "REVIEW" });
};

const addCountIssue = (
  issues: AccountDeletionPreflightIssue[],
  code: AccountDeletionPreflightIssueCode,
  value: number | null,
  disposition: AccountDeletionPreflightIssue["disposition"],
) => {
  if (isKnownCount(value) && value > 0) issues.push({ code, disposition, count: value });
};

export function evaluateAccountDeletionPreflight(
  evidence: AccountDeletionPreflightEvidence,
): AccountDeletionPreflightResult {
  const issues: AccountDeletionPreflightIssue[] = [];

  if (!evidence.requester.authenticatedOwner) {
    issues.push({ code: "AUTHENTICATED_OWNER_REQUIRED", disposition: "BLOCKER" });
  }
  if (!evidence.requester.recentlyReauthenticated) {
    issues.push({ code: "RECENT_REAUTHENTICATION_REQUIRED", disposition: "BLOCKER" });
  }

  if (evidence.roles.isLastAdministrator === true) {
    issues.push({ code: "LAST_ADMINISTRATOR", disposition: "BLOCKER" });
  } else if (evidence.roles.isLastAdministrator === null) {
    issues.push({ code: "ADMINISTRATOR_STATUS_UNKNOWN", disposition: "REVIEW" });
  }
  addUnknownCount(issues, "GOVERNANCE_ROLE_INVENTORY_UNKNOWN", evidence.roles.assignedGovernanceRoleCount);
  addCountIssue(issues, "GOVERNANCE_ROLE_TRANSFER_REQUIRED", evidence.roles.assignedGovernanceRoleCount, "REVIEW");

  addUnknownCount(issues, "CREATOR_CONTENT_INVENTORY_UNKNOWN", evidence.creatorContent.publishedQuizCount);
  addUnknownCount(issues, "CREATOR_CONTENT_INVENTORY_UNKNOWN", evidence.creatorContent.unresolvedSharedContentCount);
  addCountIssue(issues, "CREATOR_CONTENT_REVIEW_REQUIRED", evidence.creatorContent.publishedQuizCount, "REVIEW");
  addCountIssue(issues, "CREATOR_CONTENT_REVIEW_REQUIRED", evidence.creatorContent.unresolvedSharedContentCount, "REVIEW");

  addUnknownCount(issues, "ACTIVE_ATTEMPT_INVENTORY_UNKNOWN", evidence.participation.activeAttemptCount);
  addCountIssue(issues, "ACTIVE_ATTEMPTS_MUST_CLOSE", evidence.participation.activeAttemptCount, "BLOCKER");
  addUnknownCount(issues, "DISPUTE_INVENTORY_UNKNOWN", evidence.participation.openDisputeCount);
  addCountIssue(issues, "OPEN_DISPUTES_MUST_RESOLVE", evidence.participation.openDisputeCount, "BLOCKER");

  const financialCounts = [
    evidence.finance.pendingFundingCount,
    evidence.finance.pendingRefundCount,
    evidence.finance.chargebackCount,
    evidence.finance.unpaidRewardCount,
    evidence.finance.pendingPayoutCount,
  ];
  const knownFinancialTotal = financialCounts.reduce<number>(
    (sum, value) => sum + (isKnownCount(value) ? value : 0),
    0,
  );
  if (knownFinancialTotal > 0) {
    issues.push({
      code: "FINANCIAL_OBLIGATIONS_MUST_RESOLVE",
      disposition: "BLOCKER",
      count: knownFinancialTotal,
    });
  }
  if (isKnownCount(evidence.finance.unresolvedWinnerClaimCount) && evidence.finance.unresolvedWinnerClaimCount > 0) {
    issues.push({
      code: "WINNER_CLAIMS_MUST_RESOLVE",
      disposition: "BLOCKER",
      count: evidence.finance.unresolvedWinnerClaimCount,
    });
  } else if (!isKnownCount(evidence.finance.unresolvedWinnerClaimCount)) {
    issues.push({ code: "FINANCIAL_INVENTORY_UNKNOWN", disposition: "REVIEW" });
  }
  if (financialCounts.some((value) => !isKnownCount(value))) {
    issues.push({ code: "FINANCIAL_INVENTORY_UNKNOWN", disposition: "REVIEW" });
  }

  addUnknownCount(issues, "CREATOR_CONTENT_INVENTORY_UNKNOWN", evidence.inventory.editorialWorkflowRecordCount);
  addUnknownCount(issues, "CREATOR_CONTENT_INVENTORY_UNKNOWN", evidence.inventory.editorialVersionRecordCount);
  addUnknownCount(issues, "CREATOR_CONTENT_INVENTORY_UNKNOWN", evidence.inventory.editorialEventRecordCount);
  const editorialRecords = [evidence.inventory.editorialWorkflowRecordCount, evidence.inventory.editorialVersionRecordCount, evidence.inventory.editorialEventRecordCount];
  const editorialTotal = editorialRecords.reduce<number>((sum, value) => sum + (isKnownCount(value) ? value : 0), 0);
  addCountIssue(issues, "CREATOR_CONTENT_REVIEW_REQUIRED", editorialTotal, "REVIEW");

  if (!evidence.inventory.complete || !evidence.inventory.privateDataEnumerationComplete
    || !isKnownCount(evidence.inventory.rewardFundingIdempotencyRecordCount)
    || !isKnownCount(evidence.inventory.payoutBeneficiaryRecordCount)
    || !isKnownCount(evidence.inventory.learningProgressRecordCount)
    || !isKnownCount(evidence.inventory.editorialWorkflowRecordCount)
    || !isKnownCount(evidence.inventory.editorialVersionRecordCount)
    || !isKnownCount(evidence.inventory.editorialEventRecordCount)
    || !isKnownCount(evidence.inventory.peerReviewAssignmentRecordCount)
    || !isKnownCount(evidence.inventory.peerReviewSubmissionRecordCount)
    || !isKnownCount(evidence.inventory.artifactFileRecordCount)
    || !isKnownCount(evidence.inventory.aiWorkItemRecordCount ?? null)
    || !isKnownCount(evidence.inventory.coachConversationRecordCount ?? null)
    || !isKnownCount(evidence.inventory.communityPostRecordCount ?? null)
    || !isKnownCount(evidence.inventory.communityCommentRecordCount ?? null)
    || !isKnownCount(evidence.inventory.communityReportRecordCount ?? null)
    || !isKnownCount(evidence.inventory.communityModerationEventRecordCount ?? null)) {
    issues.push({ code: "PRIVATE_DATA_INVENTORY_INCOMPLETE", disposition: "REVIEW" });
  }
  if (!evidence.inventory.externalProcessorsReviewed) {
    issues.push({ code: "EXTERNAL_PROCESSOR_REVIEW_INCOMPLETE", disposition: "REVIEW" });
  }
  if (evidence.inventory.legalHoldStatus === "HELD") {
    issues.push({ code: "LEGAL_HOLD_REQUIRES_REVIEW", disposition: "REVIEW" });
  } else if (evidence.inventory.legalHoldStatus === "UNKNOWN") {
    issues.push({ code: "LEGAL_HOLD_REQUIRES_REVIEW", disposition: "REVIEW" });
  }

  const hasBlockers = issues.some((issue) => issue.disposition === "BLOCKER");
  const hasReview = issues.some((issue) => issue.disposition === "REVIEW");
  const status: AccountDeletionPreflightStatus = hasBlockers
    ? "BLOCKED"
    : hasReview ? "REVIEW_REQUIRED" : "READY";

  return { status, canBeginDeletion: status === "READY", issues };
}
