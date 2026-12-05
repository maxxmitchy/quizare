import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { adminAuth, adminDb } from "./firebase.js";
import {
  AccountDeletionPreflightStore,
  FirestoreAccountDeletionPreflightReader,
} from "./repositories/account-deletion-preflight-store.js";

if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Auth and Firestore emulators are required. Run through npm run test:authz.");
}

const suffix = randomUUID().replace(/-/g, "").slice(0, 14);
const createdUids: string[] = [];
const cleanupRefs: Array<{ delete: () => Promise<unknown> }> = [];

async function createAccount(label: string): Promise<string> {
  const account = await adminAuth.createUser({
    email: `preflight-${label}-${suffix}@example.test`,
    password: `Quizare-Preflight-${suffix}-2026!`,
    emailVerified: true,
  });
  createdUids.push(account.uid);
  await adminAuth.setCustomUserClaims(account.uid, { roles: [], admin: false });
  const roleRef = adminDb.collection("role_assignments").doc(account.uid);
  await roleRef.set({ uid: account.uid, roles: [] });
  cleanupRefs.push(roleRef);
  return account.uid;
}

function trackedDocument(collection: string, id: string) {
  const ref = adminDb.collection(collection).doc(id);
  cleanupRefs.push(ref);
  return ref;
}

async function cleanup(): Promise<void> {
  await Promise.all(cleanupRefs.reverse().map((ref) => ref.delete().catch(() => {})));
  await Promise.all(createdUids.map((uid) => adminAuth.deleteUser(uid).catch(() => {})));
}

after(async () => { await cleanup(); });

test("deletion preflight reads real Reward Challenge records with owner isolation and lifecycle classification", async () => {
  const ownerId = await createAccount("owner");
  const otherId = await createAccount("other");

  const fundingQuizId = `pf_funding_${suffix}`;
  const refundQuizId = `pf_refund_${suffix}`;
  const winnerQuizId = `pf_winner_${suffix}`;
  const provisionalQuizId = `pf_provisional_${suffix}`;
  const fundingAttemptId = `attempt_${suffix}`;
  const winnerAttemptId = `winner_attempt_${suffix}`;
  const provisionalAttemptId = `provisional_attempt_${suffix}`;

  const fundingQuiz = trackedDocument("quizzes", fundingQuizId);
  const refundQuiz = trackedDocument("quizzes", refundQuizId);
  const foreignQuiz = trackedDocument("quizzes", `foreign_${suffix}`);
  const winnerQuiz = trackedDocument("quizzes", winnerQuizId);
  const provisionalQuiz = trackedDocument("quizzes", provisionalQuizId);
  const funding = trackedDocument("reward_funding", fundingQuizId);
  const refundFunding = trackedDocument("reward_funding", refundQuizId);
  const winnerFunding = trackedDocument("reward_funding", winnerQuizId);
  const provisionalFunding = trackedDocument("reward_funding", provisionalQuizId);
  const refund = trackedDocument("reward_refunds", refundQuizId);
  const payout = trackedDocument("reward_payouts", `reward_payout_${winnerQuizId}`);
  const beneficiary = trackedDocument("reward_payout_private", winnerQuizId);
  const idempotency = trackedDocument("reward_funding_idempotency", `idempotency_${suffix}`);
  const winnerClaim = trackedDocument("reward_challenge_claims", winnerQuizId);
  const provisionalClaim = trackedDocument("reward_challenge_claims", provisionalQuizId);
  const ownerAttempt = trackedDocument("quiz_attempts", `owner_attempt_${suffix}`);
  const winnerAttempt = trackedDocument("quiz_attempts", winnerAttemptId);
  const provisionalAttempt = trackedDocument("quiz_attempts", provisionalAttemptId);
  const foreignAttempt = trackedDocument("quiz_attempts", `foreign_attempt_${suffix}`);
  const ownerDispute = trackedDocument("reward_disputes", `owner_dispute_${suffix}`);
  const foreignDispute = trackedDocument("reward_disputes", `foreign_dispute_${suffix}`);
  const learningProgress = trackedDocument("upshift_learning_progress", `${ownerId}_find-a-real-problem`);
  const foreignLearningProgress = trackedDocument("upshift_learning_progress", `${otherId}_find-a-real-problem`);
  const privateProfile = adminDb.collection("users").doc(ownerId).collection("private").doc("profile");
  cleanupRefs.push(privateProfile);
  const fairPlayCase = trackedDocument("fairplay_cases", `fairplay_${suffix}`);
  const creatorInvitation = trackedDocument("quiz_invitations", `invitation_${suffix}`);
  const opportunityBrief = trackedDocument("upshift_opportunities", `opportunity_${suffix}`);
  const opportunityResearch = trackedDocument("upshift_research_evidence", `research_${suffix}`);
  const opportunityOffer = trackedDocument("upshift_offer_versions", `offer_${suffix}`);
  const opportunityArtifact = trackedDocument("upshift_sample_artifacts", `artifact_${suffix}`);
  const opportunityReview = trackedDocument("upshift_artifact_reviews", `review_${suffix}`);
  const opportunityMarketTest = trackedDocument("upshift_market_tests", `market_test_${suffix}`);
  const opportunityFeedback = trackedDocument("upshift_market_feedback", `feedback_${suffix}`);
  const coachConversation = trackedDocument("upshift_coach_conversations", `coach_conversation_${suffix}`);
  const foreignCoachConversation = trackedDocument("upshift_coach_conversations", `foreign_coach_conversation_${suffix}`);

  await Promise.all([
    fundingQuiz.set({
      creatorId: ownerId, challengeType: "REWARD", status: "APPROVED",
      rewardChallenge: { status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 250000, currency: "NGN" },
    }),
    refundQuiz.set({
      creatorId: ownerId, challengeType: "REWARD", status: "COMPLETED",
      rewardChallenge: { status: "REFUND_PENDING", fundingStatus: "REFUND_PENDING", amountMinor: 150000, currency: "NGN" },
    }),
    foreignQuiz.set({
      creatorId: otherId, challengeType: "REWARD", status: "APPROVED",
      rewardChallenge: { status: "AWAITING_FUNDING", fundingStatus: "PENDING", amountMinor: 990000, currency: "NGN" },
    }),
    winnerQuiz.set({
      creatorId: otherId, challengeType: "REWARD", status: "COMPLETED",
      rewardChallenge: { status: "AWARDED", fundingStatus: "VERIFIED", amountMinor: 75000, currency: "NGN" },
    }),
    provisionalQuiz.set({
      creatorId: otherId, challengeType: "REWARD", status: "COMPLETED",
      rewardChallenge: { status: "WINNER_PENDING_VERIFICATION", fundingStatus: "VERIFIED", amountMinor: 65000, currency: "NGN" },
    }),
    funding.set({
      id: fundingQuizId, quizId: fundingQuizId, creatorId: ownerId,
      provider: "TRANSACTPAY", providerReference: "provider-funding-reference",
      amountMinor: 250000, currency: "NGN", status: "PENDING", currentAttemptId: fundingAttemptId,
    }),
    refundFunding.set({
      id: refundQuizId, quizId: refundQuizId, creatorId: ownerId,
      provider: "TRANSACTPAY", providerReference: "provider-refund-reference",
      amountMinor: 150000, currency: "NGN", status: "REFUND_PENDING",
    }),
    winnerFunding.set({
      quizId: winnerQuizId, creatorId: otherId, amountMinor: 75000, currency: "NGN", status: "VERIFIED",
    }),
    provisionalFunding.set({
      quizId: provisionalQuizId, creatorId: otherId, amountMinor: 65000, currency: "NGN", status: "VERIFIED",
    }),
    refund.set({
      id: `reward_refund_${refundQuizId}`, quizId: refundQuizId, creatorId: ownerId,
      provider: "TRANSACTPAY", originalProviderReference: "provider-refund-reference",
      amountMinor: 150000, currency: "NGN", status: "REFUND_PENDING",
    }),
    payout.set({
      id: `reward_payout_${winnerQuizId}`, quizId: winnerQuizId, claimId: winnerQuizId,
      winnerUserId: ownerId, amountMinor: 75000, currency: "NGN", status: "PROCESSING",
    }),
    beneficiary.set({
      quizId: winnerQuizId, userId: ownerId, provider: "TRANSACTPAY",
      accountNumber: "1234567890", bankCode: "000001", accountName: "Test Beneficiary", verified: true,
    }),
    idempotency.set({
      userId: ownerId, quizId: fundingQuizId, attemptId: fundingAttemptId,
      idempotencyKey: `checkout-key-${suffix}`,
    }),
    winnerClaim.set({
      quizId: winnerQuizId, confirmedWinnerUserId: ownerId,
      confirmedWinnerAttemptId: winnerAttemptId,
      amountMinor: 75000, currency: "NGN", status: "CONFIRMED",
    }),
    provisionalClaim.set({
      quizId: provisionalQuizId, provisionalWinnerUserId: ownerId,
      provisionalWinnerAttemptId: provisionalAttemptId,
      amountMinor: 65000, currency: "NGN", status: "AWAITING_REVIEW",
    }),
    ownerAttempt.set({ userId: ownerId, quizId: fundingQuizId, status: "IN_PROGRESS", isAdminPreview: false }),
    winnerAttempt.set({ userId: ownerId, quizId: winnerQuizId, status: "VERIFIED" }),
    provisionalAttempt.set({ userId: ownerId, quizId: provisionalQuizId, status: "SUBMITTED" }),
    foreignAttempt.set({ userId: otherId, quizId: fundingQuizId, status: "IN_PROGRESS", isAdminPreview: false }),
    ownerDispute.set({ submittedBy: ownerId, quizId: refundQuizId, status: "OPEN" }),
    foreignDispute.set({ submittedBy: otherId, quizId: refundQuizId, status: "OPEN" }),
    learningProgress.set({ uid: ownerId, lessonId: "find-a-real-problem", pathVersion: 1, status: "completed" }),
    foreignLearningProgress.set({ uid: otherId, lessonId: "find-a-real-problem", pathVersion: 1, status: "completed" }),
    privateProfile.set({ uid: ownerId, email: "owner@example.test", phone: "+2348000000000", payoutBankSummary: "Sensitive summary" }),
    fairPlayCase.set({ userId: ownerId, quizId: refundQuizId, riskScore: 88, signalDescription: "restricted", reviewStatus: "OPEN" }),
    creatorInvitation.set({ creatorId: ownerId, quizId: refundQuizId, invitationSecret: "must-not-be-returned" }),
    opportunityBrief.set({ uid: ownerId, title: "Private opportunity", problem: "A user-owned problem" }),
    opportunityResearch.set({ uid: ownerId, opportunityId: opportunityBrief.id, title: "Private research" }),
    opportunityOffer.set({ uid: ownerId, opportunityId: opportunityBrief.id, version: 1 }),
    opportunityArtifact.set({ uid: ownerId, opportunityId: opportunityBrief.id, content: "Private sample" }),
    opportunityReview.set({ uid: ownerId, opportunityId: opportunityBrief.id, decision: "accepted" }),
    opportunityMarketTest.set({ uid: ownerId, opportunityId: opportunityBrief.id, status: "planned" }),
    opportunityFeedback.set({ uid: ownerId, opportunityId: opportunityBrief.id, feedbackType: "positive" }),
    coachConversation.set({ ownerUid: ownerId, title: "My Coach thread", messages: [], createdAtMs: 1, updatedAtMs: 1 }),
    foreignCoachConversation.set({ ownerUid: otherId, title: "Foreign thread", messages: [], createdAtMs: 1, updatedAtMs: 1 }),
  ]);
  await funding.collection("attempts").doc(fundingAttemptId).set({
    id: fundingAttemptId, quizId: fundingQuizId, creatorId: ownerId, status: "AWAITING_PAYMENT",
  });
  cleanupRefs.push(funding.collection("attempts").doc(fundingAttemptId));

  const reader = new FirestoreAccountDeletionPreflightReader(adminDb, adminAuth);
  const store = new AccountDeletionPreflightStore(reader, { pageSize: 2 });
  const evidence = await store.load(ownerId, {
    authenticatedOwner: true,
    recentlyReauthenticated: true,
  });

  assert.equal(evidence.participation.activeAttemptCount, 1);
  assert.equal(evidence.participation.openDisputeCount, 1);
  assert.equal(evidence.finance.pendingFundingCount, 1);
  assert.equal(evidence.finance.pendingRefundCount, 1);
  assert.equal(evidence.finance.pendingPayoutCount, 1);
  assert.equal(evidence.finance.unpaidRewardCount, 0);
  assert.equal(evidence.finance.unresolvedWinnerClaimCount, 1);
  assert.equal(evidence.inventory.rewardFundingIdempotencyRecordCount, 1);
  assert.equal(evidence.inventory.payoutBeneficiaryRecordCount, 1);
  assert.equal(evidence.inventory.privateProfileRecordCount, 1);
  assert.equal(evidence.inventory.fairPlayCaseRecordCount, 1);
  assert.equal(evidence.inventory.creatorInvitationRecordCount, 1);
  assert.equal(evidence.inventory.opportunityBriefRecordCount, 1);
  assert.equal(evidence.inventory.opportunityResearchRecordCount, 1);
  assert.equal(evidence.inventory.opportunityOfferVersionRecordCount, 1);
  assert.equal(evidence.inventory.opportunityArtifactRecordCount, 1);
  assert.equal(evidence.inventory.opportunityReviewRecordCount, 1);
  assert.equal(evidence.inventory.opportunityMarketTestRecordCount, 1);
  assert.equal(evidence.inventory.opportunityFeedbackRecordCount, 1);
  assert.equal(evidence.inventory.learningProgressRecordCount, 1);
  assert.equal(evidence.inventory.coachConversationRecordCount, 1);
  assert.equal(evidence.inventory.complete, false);
  assert.equal(evidence.inventory.privateDataEnumerationComplete, false);

  await provisionalClaim.update({ status: "FUTURE_UNRECOGNISED_STATUS" });
  const unknown = await store.load(ownerId, {
    authenticatedOwner: true,
    recentlyReauthenticated: true,
  });
  assert.equal(unknown.finance.unresolvedWinnerClaimCount, null);
  assert.equal(unknown.finance.pendingPayoutCount, null);
});

test("deletion preflight fails closed on real emulator pagination exhaustion and Firestore read errors", async () => {
  const ownerId = await createAccount("failure-path");
  const firstQuiz = trackedDocument("quizzes", "pf_failure_a_" + suffix);
  const secondQuiz = trackedDocument("quizzes", "pf_failure_b_" + suffix);
  await Promise.all([
    firstQuiz.set({ creatorId: ownerId, status: "DRAFT", challengeType: "STANDARD" }),
    secondQuiz.set({ creatorId: ownerId, status: "DRAFT", challengeType: "STANDARD" }),
  ]);
  const reader = new FirestoreAccountDeletionPreflightReader(adminDb, adminAuth);
  await assert.rejects(
    () => new AccountDeletionPreflightStore(reader, { pageSize: 1, maxPagesPerCollection: 1 }).load(ownerId, {
      authenticatedOwner: true, recentlyReauthenticated: true,
    }),
    (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "PREFLIGHT_PAGE_LIMIT_EXCEEDED",
  );

  const failingReader = {
    getDocument: (...args: Parameters<typeof reader.getDocument>) => reader.getDocument(...args),
    getOwnedPage: (collection: string, ownerField: string, uid: string, pageSize: number, cursor: Parameters<typeof reader.getOwnedPage>[4]) =>
      collection === "quizzes"
        ? reader.getOwnedPage("invalid//collection", ownerField, uid, pageSize, cursor)
        : reader.getOwnedPage(collection, ownerField, uid, pageSize, cursor),
    getOwnedSubcollectionPage: (...args: Parameters<typeof reader.getOwnedSubcollectionPage>) => reader.getOwnedSubcollectionPage(...args),
    listAuthUsers: (...args: Parameters<typeof reader.listAuthUsers>) => reader.listAuthUsers(...args),
  };
  await assert.rejects(
    () => new AccountDeletionPreflightStore(failingReader).load(ownerId, {
      authenticatedOwner: true, recentlyReauthenticated: true,
    }),
  );
});
