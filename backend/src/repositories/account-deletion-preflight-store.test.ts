import assert from "node:assert/strict";
import testRunner from "node:test";
import type { UserRecord } from "firebase-admin/auth";
import {
  AccountDeletionPreflightLoadError,
  AccountDeletionPreflightStore,
  type AccountDeletionInventoryCursor,
  type AccountDeletionInventoryPage,
  type AccountDeletionPreflightReader,
} from "./account-deletion-preflight-store.js";

const test = testRunner;
class FakeReader implements AccountDeletionPreflightReader {
  readonly documents = new Map<string, { id: string; data: Record<string, unknown> } | null>();
  readonly collections = new Map<string, Array<{ id: string; data: Record<string, unknown> }>>();
  readonly authPages: Array<{ users: UserRecord[]; pageToken?: string }> = [];
  readonly subcollections = new Map<string, Array<{ id: string; data: Record<string, unknown> }>>();
  readonly subcollectionCalls: Array<{ parentCollection: string; parentId: string; subcollection: string; ownerField: string; uid: string }> = [];
  readonly calls: Array<{ collection: string; ownerField: string; uid: string }> = [];
  failCollection: string | null = null;
  overridePage: ((collection: string, cursor: AccountDeletionInventoryCursor | null, pageSize: number) => AccountDeletionInventoryPage) | null = null;

  async getDocument(collection: string, id: string) {
    return this.documents.get(`${collection}/${id}`) ?? null;
  }

  async getOwnedPage(collection: string, ownerField: string, uid: string, pageSize: number, cursor: AccountDeletionInventoryCursor | null) {
    this.calls.push({ collection, ownerField, uid });
    if (this.failCollection === collection) throw new Error("inventory read failed");
    if (this.overridePage) return this.overridePage(collection, cursor, pageSize);
    const owned = (this.collections.get(collection) ?? []).filter((item) => item.data[ownerField] === uid).sort((a, b) => a.id.localeCompare(b.id));
    const offset = cursor ? Number(cursor.token) : 0;
    const records = owned.slice(offset, offset + pageSize);
    const nextOffset = offset + records.length;
    return { records, nextCursor: records.length === pageSize ? { id: records.at(-1)!.id, token: nextOffset } : null };
  }

  async getOwnedSubcollectionPage(
    parentCollection: string,
    parentId: string,
    subcollection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDeletionInventoryCursor | null,
  ) {
    this.subcollectionCalls.push({ parentCollection, parentId, subcollection, ownerField, uid });
    const key = `${parentCollection}/${parentId}/${subcollection}`;
    const owned = (this.subcollections.get(key) ?? [])
      .filter((item) => item.data[ownerField] === uid)
      .sort((a, b) => a.id.localeCompare(b.id));
    const offset = cursor ? Number(cursor.token) : 0;
    const records = owned.slice(offset, offset + pageSize);
    const nextOffset = offset + records.length;
    return { records, nextCursor: records.length === pageSize ? { id: records.at(-1)!.id, token: nextOffset } : null };
  }

  async listAuthUsers(pageSize: number, pageToken?: string) {
    const index = pageToken ? Number(pageToken) : 0;
    const page = this.authPages[index] ?? { users: [] };
    return { users: page.users.slice(0, pageSize), ...(page.pageToken ? { pageToken: page.pageToken } : {}) };
  }
}

const user = (uid: string, customClaims: Record<string, unknown> = {}) =>
  ({ uid, customClaims } as UserRecord);

const setup = () => {
  const reader = new FakeReader();
  reader.authPages.push({ users: [user("member-1")] });
  reader.documents.set("role_assignments/member-1", { id: "member-1", data: { uid: "member-1", roles: [] } });
  return reader;
};

test("does not enumerate sensitive inventories before owner authentication and recent re-authentication", async () => {
  for (const requester of [
    { authenticatedOwner: false, recentlyReauthenticated: true },
    { authenticatedOwner: true, recentlyReauthenticated: false },
  ]) {
    const reader = setup();
    const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", requester);
    assert.deepEqual(reader.calls, []);
    assert.equal(evidence.roles.isLastAdministrator, null);
    assert.equal(evidence.creatorContent.unresolvedSharedContentCount, null);
    assert.equal(evidence.finance.pendingPayoutCount, null);
    assert.equal(evidence.inventory.complete, false);
  }
});

test("loads bounded creator, attempt and dispute inventories using verified owner fields", async () => {
  const reader = setup();
  reader.collections.set("quizzes", [
    { id: "quiz-1", data: { creatorId: "member-1", status: "LIVE" } },
    { id: "quiz-2", data: { creatorId: "member-1", status: "DRAFT" } },
    { id: "foreign", data: { creatorId: "member-2", status: "LIVE" } },
  ]);
  reader.collections.set("quiz_attempts", [
    { id: "attempt-1", data: { userId: "member-1", status: "IN_PROGRESS" } },
    { id: "attempt-2", data: { userId: "member-1", status: "EXPIRED" } },
  ]);
  reader.collections.set("upshift_community_posts", [
    { id: "community-post", data: { ownerUid: "member-1", status: "pending_review", visibility: "members" } },
  ]);
  reader.collections.set("upshift_community_comments", [
    { id: "community-comment", data: { ownerUid: "member-1", status: "pending_review" } },
  ]);
  reader.collections.set("upshift_community_reports", [
    { id: "community-report", data: { reporterUid: "member-1", status: "open" } },
  ]);
  reader.collections.set("upshift_community_moderation_events", [
    { id: "community-event", data: { actorUid: "member-1", action: "hide" } },
  ]);
  reader.collections.set("upshift_ai_work_items", [
    { id: "worker-own", data: { ownerUid: "member-1", status: "needs_user_approval" } },
    { id: "worker-other", data: { ownerUid: "member-2", status: "completed" } },
  ]);
  reader.collections.set("upshift_artifact_files", [
    { id: "file-own", data: { ownerUid: "member-1", status: "available", objectPath: "upshift/private/member-1/file" } },
    { id: "file-other", data: { ownerUid: "member-2", status: "available" } },
  ]);
  reader.collections.set("reward_disputes", [
    { id: "dispute-1", data: { submittedBy: "member-1", status: "OPEN" } },
    { id: "dispute-2", data: { submittedBy: "member-1", status: "DECIDED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader, { pageSize: 1 }).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.deepEqual(evidence.creatorContent, { publishedQuizCount: 1, unresolvedSharedContentCount: 2 });
  assert.deepEqual(evidence.participation, { activeAttemptCount: 1, openDisputeCount: 1 });
  assert.deepEqual(
    [...new Set(reader.calls.map((call) => call.collection))].sort(),
    ["fairplay_cases", "quiz_attempts", "quiz_invitations", "quizzes", "reward_challenge_claims", "reward_disputes", "reward_funding", "reward_funding_idempotency", "reward_payout_private", "reward_payouts", "reward_refunds", "upshift_ai_work_items", "upshift_artifact_files", "upshift_artifact_reviews", "upshift_coach_conversations", "upshift_community_comments", "upshift_community_moderation_events", "upshift_community_posts", "upshift_community_reports", "upshift_editorial_events", "upshift_editorial_versions", "upshift_editorial_workflows", "upshift_learning_progress", "upshift_market_feedback", "upshift_market_tests", "upshift_offer_versions", "upshift_opportunities", "upshift_peer_review_assignments", "upshift_peer_review_submissions", "upshift_research_evidence", "upshift_sample_artifacts"],
  );
  assert.ok(reader.calls.length >= 18);
  assert.equal(evidence.inventory.complete, false);
  assert.equal(evidence.inventory.opportunityBriefRecordCount, 0);
  assert.equal(evidence.inventory.opportunityResearchRecordCount, 0);
  assert.equal(evidence.inventory.opportunityOfferVersionRecordCount, 0);
  assert.equal(evidence.inventory.opportunityArtifactRecordCount, 0);
  assert.equal(evidence.inventory.opportunityReviewRecordCount, 0);
  assert.equal(evidence.inventory.opportunityMarketTestRecordCount, 0);
  assert.equal(evidence.inventory.opportunityFeedbackRecordCount, 0);
  assert.equal(evidence.inventory.artifactFileRecordCount, 1);
  assert.equal(evidence.inventory.aiWorkItemRecordCount, 1);
  assert.equal(evidence.inventory.communityPostRecordCount, 1);
  assert.equal(evidence.inventory.communityCommentRecordCount, 1);
  assert.equal(evidence.inventory.communityReportRecordCount, 1);
  assert.equal(evidence.inventory.communityModerationEventRecordCount, 1);
  assert.equal(evidence.inventory.peerReviewAssignmentRecordCount, 0);
  assert.equal(evidence.inventory.peerReviewSubmissionRecordCount, 0);
  assert.equal(evidence.inventory.learningProgressRecordCount, 0);
  assert.equal(evidence.finance.chargebackCount, null);
});

test("does not treat admin preview attempts as active participant attempts", async () => {
  const reader = setup();
  reader.collections.set("quiz_attempts", [
    { id: "preview", data: { userId: "member-1", status: "IN_PROGRESS", isAdminPreview: true } },
    { id: "real", data: { userId: "member-1", status: "IN_PROGRESS", isAdminPreview: false } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.participation.activeAttemptCount, 1);
});

test("counts active funding attempts, pending refunds and unresolved winner payouts", async () => {
  const reader = setup();
  reader.collections.set("quizzes", [
    { id: "quiz-funding", data: { creatorId: "member-1", challengeType: "REWARD", status: "APPROVED", rewardChallenge: { status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 1000, currency: "NGN" } } },
    { id: "quiz-refund", data: { creatorId: "member-1", challengeType: "REWARD", status: "COMPLETED", rewardChallenge: { status: "REFUND_PENDING", fundingStatus: "REFUND_PENDING", amountMinor: 500, currency: "NGN" } } },
  ]);
  reader.collections.set("reward_funding", [
    { id: "quiz-funding", data: { id: "quiz-funding", quizId: "quiz-funding", creatorId: "member-1", amountMinor: 1000, currency: "NGN", status: "PENDING", currentAttemptId: "attempt-open" } },
    { id: "quiz-refund", data: { id: "quiz-refund", quizId: "quiz-refund", creatorId: "member-1", amountMinor: 500, currency: "NGN", provider: "TRANSACTPAY", providerReference: "provider-refund-123", status: "REFUND_PENDING" } },
  ]);
  reader.subcollections.set("reward_funding/quiz-funding/attempts", [
    { id: "attempt-open", data: { id: "attempt-open", quizId: "quiz-funding", creatorId: "member-1", status: "AWAITING_PAYMENT" } },
  ]);
  reader.collections.set("reward_refunds", [
    { id: "quiz-refund", data: { quizId: "quiz-refund", creatorId: "member-1", provider: "TRANSACTPAY", originalProviderReference: "provider-refund-123", amountMinor: 500, currency: "NGN", status: "REFUND_PENDING" } },
  ]);
  reader.collections.set("reward_payouts", [
    { id: "reward_payout_quiz-winner", data: { quizId: "quiz-winner", claimId: "quiz-winner", winnerUserId: "member-1", amountMinor: 750, currency: "NGN", status: "PROCESSING" } },
  ]);
  reader.collections.set("reward_challenge_claims", [
    { id: "quiz-winner", data: { quizId: "quiz-winner", confirmedWinnerUserId: "member-1", confirmedWinnerAttemptId: "attempt-winner", amountMinor: 750, currency: "NGN", status: "CONFIRMED" } },
  ]);
  reader.collections.set("reward_funding_idempotency", [
    { id: "idempotency-owner", data: { userId: "member-1", quizId: "quiz-funding", attemptId: "attempt-open", idempotencyKey: "checkout-idempotency-key" } },
    { id: "idempotency-other", data: { userId: "member-2", quizId: "quiz-funding", attemptId: "attempt-open", idempotencyKey: "other-owner-key" } },
  ]);
  reader.collections.set("reward_payout_private", [
    { id: "quiz-winner", data: { quizId: "quiz-winner", userId: "member-1", verified: true, accountNumber: "1234567890" } },
    { id: "other-beneficiary", data: { quizId: "other-beneficiary", userId: "member-2", verified: true } },
  ]);
  reader.collections.set("reward_challenge_claims", [
    { id: "quiz-winner", data: { quizId: "quiz-winner", confirmedWinnerUserId: "member-1", confirmedWinnerAttemptId: "attempt-winner", amountMinor: 750, currency: "NGN", status: "CONFIRMED" } },
    { id: "quiz-provisional", data: { quizId: "quiz-provisional", provisionalWinnerUserId: "member-1", provisionalWinnerAttemptId: "attempt-provisional", amountMinor: 650, currency: "NGN", status: "AWAITING_REVIEW" } },
  ]);
  reader.documents.set("quizzes/quiz-winner", {
    id: "quiz-winner", data: { creatorId: "creator-1", challengeType: "REWARD", rewardChallenge: { status: "AWARDED", fundingStatus: "VERIFIED", amountMinor: 750, currency: "NGN" } },
  });
  reader.documents.set("reward_funding/quiz-winner", {
    id: "quiz-winner", data: { quizId: "quiz-winner", creatorId: "creator-1", status: "VERIFIED", amountMinor: 750, currency: "NGN" },
  });
  reader.documents.set("quizzes/quiz-provisional", {
    id: "quiz-provisional", data: { creatorId: "creator-2", challengeType: "REWARD", rewardChallenge: { status: "WINNER_PENDING_VERIFICATION", fundingStatus: "VERIFIED", amountMinor: 650, currency: "NGN" } },
  });
  reader.documents.set("reward_funding/quiz-provisional", {
    id: "quiz-provisional", data: { quizId: "quiz-provisional", creatorId: "creator-2", status: "VERIFIED", amountMinor: 650, currency: "NGN" },
  });
  reader.collections.set("quiz_attempts", [
    { id: "attempt-winner", data: { userId: "member-1", quizId: "quiz-winner", status: "VERIFIED" } },
    { id: "attempt-provisional", data: { userId: "member-1", quizId: "quiz-provisional", status: "SUBMITTED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.deepEqual(evidence.finance, {
    pendingFundingCount: 1,
    pendingRefundCount: 1,
    chargebackCount: null,
    unpaidRewardCount: 0,
    pendingPayoutCount: 1,
    unresolvedWinnerClaimCount: 1,
  });
  assert.equal(evidence.inventory.rewardFundingIdempotencyRecordCount, 1);
  assert.equal(evidence.inventory.payoutBeneficiaryRecordCount, 1);
  assert.deepEqual(reader.subcollectionCalls, [
    {
      parentCollection: "users", parentId: "member-1",
      subcollection: "private", ownerField: "uid", uid: "member-1",
    },
    {
      parentCollection: "reward_funding", parentId: "quiz-funding",
      subcollection: "attempts", ownerField: "creatorId", uid: "member-1",
    },
    {
      parentCollection: "reward_funding", parentId: "quiz-refund",
      subcollection: "attempts", ownerField: "creatorId", uid: "member-1",
    },
  ]);
});

test("counts a creator's confirmed winner reward when no payout ledger exists", async () => {
  const reader = setup();
  reader.collections.set("quizzes", [
    { id: "quiz-created", data: { creatorId: "member-1", challengeType: "REWARD", status: "COMPLETED", rewardChallenge: { status: "AWARDED", fundingStatus: "VERIFIED", amountMinor: 1000, currency: "NGN" } } },
  ]);
  reader.documents.set("reward_challenge_claims/quiz-created", {
    id: "quiz-created",
    data: { quizId: "quiz-created", status: "CONFIRMED", confirmedWinnerUserId: "winner-1", confirmedWinnerAttemptId: "attempt-winner", amountMinor: 1000, currency: "NGN" },
  });
  reader.collections.set("reward_funding", [
    { id: "quiz-created", data: { quizId: "quiz-created", creatorId: "member-1", amountMinor: 1000, currency: "NGN", status: "VERIFIED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.finance.unpaidRewardCount, 1);
});

test("recognises a creator reward as settled only when claim and payout both reconcile", async () => {
  const reader = setup();
  reader.collections.set("quizzes", [
    { id: "quiz-created", data: { creatorId: "member-1", challengeType: "REWARD", status: "COMPLETED", rewardChallenge: { status: "PAID", fundingStatus: "VERIFIED", amountMinor: 1000, currency: "NGN" } } },
  ]);
  reader.documents.set("reward_challenge_claims/quiz-created", {
    id: "quiz-created",
    data: { quizId: "quiz-created", status: "SETTLED", confirmedWinnerUserId: "winner-1", confirmedWinnerAttemptId: "attempt-winner", amountMinor: 1000, currency: "NGN" },
  });
  reader.documents.set("reward_payouts/reward_payout_quiz-created", {
    id: "reward_payout_quiz-created",
    data: { quizId: "quiz-created", claimId: "quiz-created", winnerUserId: "winner-1", amountMinor: 1000, currency: "NGN", status: "PAID" },
  });
  reader.collections.set("reward_funding", [
    { id: "quiz-created", data: { quizId: "quiz-created", creatorId: "member-1", amountMinor: 1000, currency: "NGN", status: "VERIFIED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.finance.unpaidRewardCount, 0);
});

test("keeps creator reward liabilities unknown when claim and payout state disagree", async () => {
  const reader = setup();
  reader.collections.set("quizzes", [
    { id: "quiz-created", data: { creatorId: "member-1", challengeType: "REWARD", status: "COMPLETED", rewardChallenge: { status: "AWARDED", fundingStatus: "VERIFIED", amountMinor: 1000, currency: "NGN" } } },
  ]);
  reader.documents.set("reward_challenge_claims/quiz-created", {
    id: "quiz-created",
    data: { quizId: "quiz-created", status: "CONFIRMED", confirmedWinnerUserId: "winner-1", confirmedWinnerAttemptId: "attempt-winner", amountMinor: 1000, currency: "NGN" },
  });
  reader.documents.set("reward_payouts/reward_payout_quiz-created", {
    id: "reward_payout_quiz-created",
    data: { quizId: "quiz-created", claimId: "quiz-created", winnerUserId: "someone-else", amountMinor: 1000, currency: "NGN", status: "PAID" },
  });
  reader.collections.set("reward_funding", [
    { id: "quiz-created", data: { quizId: "quiz-created", creatorId: "member-1", amountMinor: 1000, currency: "NGN", status: "VERIFIED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.finance.unpaidRewardCount, null);
});

test("keeps funding and payout counts unknown when nested attempts or winner claims do not reconcile", async () => {
  const reader = setup();
  reader.collections.set("reward_funding", [
    { id: "quiz-funding", data: { quizId: "quiz-funding", creatorId: "member-1", status: "PENDING", currentAttemptId: "missing-attempt" } },
  ]);
  reader.collections.set("reward_payouts", [
    { id: "reward_payout_quiz-winner", data: { quizId: "quiz-winner", winnerUserId: "member-1", status: "PAID" } },
  ]);
  reader.collections.set("reward_challenge_claims", [
    { id: "quiz-winner", data: { quizId: "quiz-winner", confirmedWinnerUserId: "member-1", status: "CONFIRMED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.finance.pendingFundingCount, null);
  assert.equal(evidence.finance.pendingPayoutCount, null);
});

test("blocks a confirmed winner when the payout ledger has not yet been created", async () => {
  const reader = setup();
  reader.collections.set("reward_challenge_claims", [
    { id: "quiz-winner", data: { quizId: "quiz-winner", confirmedWinnerUserId: "member-1", confirmedWinnerAttemptId: "attempt-winner", amountMinor: 750, currency: "NGN", status: "CONFIRMED" } },
  ]);
  reader.documents.set("quizzes/quiz-winner", {
    id: "quiz-winner", data: { creatorId: "creator-1", challengeType: "REWARD", rewardChallenge: { status: "AWARDED", fundingStatus: "VERIFIED", amountMinor: 750, currency: "NGN" } },
  });
  reader.documents.set("reward_funding/quiz-winner", {
    id: "quiz-winner", data: { quizId: "quiz-winner", creatorId: "creator-1", status: "VERIFIED", amountMinor: 750, currency: "NGN" },
  });
  reader.collections.set("quiz_attempts", [
    { id: "attempt-winner", data: { userId: "member-1", quizId: "quiz-winner", status: "VERIFIED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.finance.pendingPayoutCount, 1);
});

test("keeps private reward inventory and provisional winner claims unknown when owner references disagree", async () => {
  const reader = setup();
  reader.collections.set("quizzes", [
    { id: "quiz-funding", data: { creatorId: "member-1", challengeType: "REWARD", status: "APPROVED", rewardChallenge: { status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 1000, currency: "NGN" } } },
  ]);
  reader.collections.set("reward_funding", [
    { id: "quiz-funding", data: { quizId: "quiz-funding", creatorId: "member-1", amountMinor: 1000, currency: "NGN", status: "PENDING", currentAttemptId: "attempt-open" } },
  ]);
  reader.subcollections.set("reward_funding/quiz-funding/attempts", [
    { id: "attempt-open", data: { id: "attempt-open", quizId: "quiz-funding", creatorId: "member-1", status: "AWAITING_PAYMENT" } },
  ]);
  reader.collections.set("reward_funding_idempotency", [
    { id: "idempotency-owner", data: { userId: "member-1", quizId: "quiz-funding", attemptId: "missing-attempt", idempotencyKey: "checkout-idempotency-key" } },
  ]);
  reader.collections.set("reward_challenge_claims", [
    { id: "quiz-provisional", data: { quizId: "quiz-provisional", provisionalWinnerUserId: "member-1", status: "UNRECOGNISED" } },
  ]);
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.inventory.rewardFundingIdempotencyRecordCount, null);
  assert.equal(evidence.finance.unresolvedWinnerClaimCount, null);
  assert.equal(evidence.finance.pendingPayoutCount, null);
});

test("detects the last administrator using all Firebase Auth pages", async () => {
  const reader = setup();
  reader.authPages.splice(0, reader.authPages.length,
    { users: [user("member-1", { admin: true })], pageToken: "1" },
    { users: [user("member-2", { roles: ["REVIEWER"] })] },
  );
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.roles.isLastAdministrator, true);
});

test("does not mark an administrator as last when another administrator exists", async () => {
  const reader = setup();
  reader.authPages.splice(0, reader.authPages.length, {
    users: [user("member-1", { roles: ["ADMIN"] }), user("member-2", { admin: true })],
  });
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.roles.isLastAdministrator, false);
});


test("requires Firestore role assignments to match Firebase Auth claims", async () => {
  const reader = setup();
  reader.authPages.splice(0, reader.authPages.length, { users: [user("member-1", { roles: ["ADMIN"] })] });
  reader.documents.set("role_assignments/member-1", { id: "member-1", data: { uid: "member-1", roles: [] } });
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.roles.isLastAdministrator, true);
  assert.equal(evidence.roles.assignedGovernanceRoleCount, null);
});

test("keeps unknown attempt, dispute and role schemas unresolved", async () => {
  const reader = setup();
  reader.collections.set("quiz_attempts", [{ id: "attempt-1", data: { userId: "member-1", status: "NEW_UNKNOWN_STATUS" } }]);
  reader.collections.set("reward_disputes", [{ id: "dispute-1", data: { submittedBy: "member-1" } }]);
  reader.documents.set("role_assignments/member-1", { id: "member-1", data: { uid: "member-1", roles: ["UNRECOGNISED"] } });
  const evidence = await new AccountDeletionPreflightStore(reader).load("member-1", {
    authenticatedOwner: true, recentlyReauthenticated: true,
  });
  assert.equal(evidence.participation.activeAttemptCount, null);
  assert.equal(evidence.participation.openDisputeCount, null);
  assert.equal(evidence.roles.assignedGovernanceRoleCount, null);
});

test("fails closed on read errors, owner mismatches, duplicate records and page exhaustion", async () => {
  const reader = setup();
  reader.failCollection = "quizzes";
  await assert.rejects(
    () => new AccountDeletionPreflightStore(reader).load("member-1", { authenticatedOwner: true, recentlyReauthenticated: true }),
    /inventory read failed/,
  );

  reader.failCollection = null;
  reader.overridePage = (collection) => collection === "quizzes"
    ? { records: [{ id: "foreign", data: { creatorId: "member-2", status: "LIVE" } }], nextCursor: null }
    : { records: [], nextCursor: null };
  await assert.rejects(
    () => new AccountDeletionPreflightStore(reader).load("member-1", { authenticatedOwner: true, recentlyReauthenticated: true }),
    (error: unknown) => error instanceof AccountDeletionPreflightLoadError && error.code === "PREFLIGHT_OWNER_MISMATCH",
  );

  reader.overridePage = (collection, cursor) => collection !== "quizzes"
    ? { records: [], nextCursor: null }
    : cursor
      ? { records: [{ id: "same", data: { creatorId: "member-1", status: "LIVE" } }], nextCursor: null }
      : { records: [{ id: "same", data: { creatorId: "member-1", status: "LIVE" } }], nextCursor: { id: "same", token: 1 } };
  await assert.rejects(
    () => new AccountDeletionPreflightStore(reader, { pageSize: 1 }).load("member-1", { authenticatedOwner: true, recentlyReauthenticated: true }),
    (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "PREFLIGHT_DUPLICATE_RECORD",
  );

  reader.overridePage = (collection, cursor) => collection !== "quizzes"
    ? { records: [], nextCursor: null }
    : cursor
      ? { records: [{ id: "quiz-2", data: { creatorId: "member-1", status: "LIVE" } }], nextCursor: { id: "quiz-2", token: 2 } }
      : { records: [{ id: "quiz-1", data: { creatorId: "member-1", status: "LIVE" } }], nextCursor: { id: "quiz-1", token: 1 } };
  await assert.rejects(
    () => new AccountDeletionPreflightStore(reader, { pageSize: 1, maxPagesPerCollection: 1 }).load("member-1", { authenticatedOwner: true, recentlyReauthenticated: true }),
    (error: unknown) => error instanceof AccountDeletionPreflightLoadError && error.code === "PREFLIGHT_PAGE_LIMIT_EXCEEDED",
  );
});

test("requires a complete Auth inventory rather than assuming no other administrator", async () => {
  const reader = setup();
  reader.authPages.splice(0, reader.authPages.length, { users: [user("member-1", { admin: true })], pageToken: "1" });
  await assert.rejects(
    () => new AccountDeletionPreflightStore(reader, { authPageSize: 1, maxAuthPages: 1 }).load("member-1", {
      authenticatedOwner: true, recentlyReauthenticated: true,
    }),
    (error: unknown) => error instanceof AccountDeletionPreflightLoadError && error.code === "PREFLIGHT_AUTH_PAGE_LIMIT_EXCEEDED",
  );
});
