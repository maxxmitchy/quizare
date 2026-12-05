import { FieldPath, type Firestore, type Query, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { Auth, UserRecord } from "firebase-admin/auth";
import type {
  AccountDeletionPreflightEvidence,
} from "../domain/account-deletion-preflight.js";

export type AccountDeletionInventoryRecord = { id: string; data: Record<string, unknown> };
export type AccountDeletionInventoryCursor = { id: string; token: unknown };
export type AccountDeletionInventoryPage = {
  records: AccountDeletionInventoryRecord[];
  nextCursor: AccountDeletionInventoryCursor | null;
};

export interface AccountDeletionPreflightReader {
  getDocument(collection: string, documentId: string): Promise<AccountDeletionInventoryRecord | null>;
  getOwnedPage(
    collection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDeletionInventoryCursor | null,
  ): Promise<AccountDeletionInventoryPage>;
  getOwnedSubcollectionPage(
    parentCollection: string,
    parentId: string,
    subcollection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDeletionInventoryCursor | null,
  ): Promise<AccountDeletionInventoryPage>;
  listAuthUsers(pageSize: number, pageToken?: string): Promise<{ users: UserRecord[]; pageToken?: string }>;
}

export class FirestoreAccountDeletionPreflightReader implements AccountDeletionPreflightReader {
  constructor(private readonly db: Firestore, private readonly auth: Auth) {}

  async getDocument(collection: string, documentId: string): Promise<AccountDeletionInventoryRecord | null> {
    const snapshot = await this.db.collection(collection).doc(documentId).get();
    return snapshot.exists ? { id: snapshot.id, data: snapshot.data() ?? {} } : null;
  }

  async getOwnedPage(
    collection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDeletionInventoryCursor | null,
  ): Promise<AccountDeletionInventoryPage> {
    let query: Query = this.db.collection(collection)
      .where(ownerField, "==", uid)
      .orderBy(FieldPath.documentId())
      .limit(pageSize);
    if (cursor) query = query.startAfter(cursor.token as QueryDocumentSnapshot);
    const snapshot = await query.get();
    const records = snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
    const last = snapshot.docs.at(-1);
    return {
      records,
      nextCursor: snapshot.docs.length === pageSize && last
        ? { id: last.id, token: last }
        : null,
    };
  }

  async getOwnedSubcollectionPage(
    parentCollection: string,
    parentId: string,
    subcollection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDeletionInventoryCursor | null,
  ): Promise<AccountDeletionInventoryPage> {
    let query: Query = this.db.collection(parentCollection).doc(parentId).collection(subcollection)
      .where(ownerField, "==", uid)
      .orderBy(FieldPath.documentId())
      .limit(pageSize);
    if (cursor) query = query.startAfter(cursor.token as QueryDocumentSnapshot);
    const snapshot = await query.get();
    const records = snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
    const last = snapshot.docs.at(-1);
    return {
      records,
      nextCursor: snapshot.docs.length === pageSize && last
        ? { id: last.id, token: last }
        : null,
    };
  }

  async listAuthUsers(pageSize: number, pageToken?: string) {
    const page = await this.auth.listUsers(pageSize, pageToken);
    return { users: page.users, ...(page.pageToken ? { pageToken: page.pageToken } : {}) };
  }
}

export type AccountDeletionPreflightStoreOptions = {
  pageSize?: number;
  maxPagesPerCollection?: number;
  authPageSize?: number;
  maxAuthPages?: number;
};

export type AccountDeletionPreflightLoadErrorCode =
  | "INVALID_PREFLIGHT_IDENTITY"
  | "PREFLIGHT_PAGE_INVALID"
  | "PREFLIGHT_CURSOR_INVALID"
  | "PREFLIGHT_PAGE_LIMIT_EXCEEDED"
  | "PREFLIGHT_OWNER_MISMATCH"
  | "PREFLIGHT_DUPLICATE_RECORD"
  | "PREFLIGHT_AUTH_PAGE_LIMIT_EXCEEDED";

export class AccountDeletionPreflightLoadError extends Error {
  constructor(readonly code: AccountDeletionPreflightLoadErrorCode, message: string) {
    super(message);
    this.name = "AccountDeletionPreflightLoadError";
  }
}

const QUIZ_PUBLISHED_STATUSES = new Set([
  "APPROVED", "PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED",
  "LIVE", "COMPLETED", "RESULTS_FINALIZED", "SUSPENDED",
]);
const QUIZ_KNOWN_STATUSES = new Set([
  "DRAFT", "SUBMITTED_FOR_REVIEW", "REVIEW_IN_PROGRESS", "CHANGES_REQUESTED",
  ...QUIZ_PUBLISHED_STATUSES,
]);
const ATTEMPT_KNOWN_STATUSES = new Set([
  "IN_PROGRESS", "SUBMITTED", "EXPIRED", "ABANDONED", "VERIFIED", "DISQUALIFIED",
]);
const DISPUTE_KNOWN_STATUSES = new Set(["OPEN", "DECIDED"]);
const FUNDING_PARENT_KNOWN_STATUSES = new Set([
  "PENDING", "VERIFIED", "FAILED", "REFUND_PENDING", "REFUNDED", "RECONCILIATION_REQUIRED",
]);
const FUNDING_ATTEMPT_KNOWN_STATUSES = new Set([
  "CREATED", "CHECKOUT_CREATED", "AWAITING_PAYMENT", "VERIFIED", "FAILED", "RECONCILIATION_REQUIRED",
]);
const REFUND_KNOWN_STATUSES = new Set(["PENDING", "REFUND_PENDING", "RECONCILIATION_REQUIRED", "REFUNDED"]);
const PAYOUT_KNOWN_STATUSES = new Set([
  "PENDING", "PROCESSING", "PAID", "FAILED", "REVERSED", "RECONCILIATION_REQUIRED",
]);
const CLAIM_KNOWN_STATUSES = new Set(["OPEN", "RESERVED", "AWAITING_REVIEW", "CONFIRMED", "DISQUALIFIED", "SETTLED"]);
const REWARD_CHALLENGE_KNOWN_STATUSES = new Set([
  "DRAFT", "AWAITING_REVIEW", "AWAITING_FUNDING", "LIVE", "WINNER_PENDING_VERIFICATION",
  "AWARDED", "PAID", "EXPIRED", "REFUND_PENDING", "REFUNDED", "CANCELLED",
]);
const MANAGED_ROLES = new Set(["REVIEWER", "MODERATOR", "ADMIN"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export class AccountDeletionPreflightStore {
  private readonly pageSize: number;
  private readonly maxPagesPerCollection: number;
  private readonly authPageSize: number;
  private readonly maxAuthPages: number;

  constructor(
    private readonly reader: AccountDeletionPreflightReader,
    options: AccountDeletionPreflightStoreOptions = {},
  ) {
    this.pageSize = options.pageSize ?? 250;
    this.maxPagesPerCollection = options.maxPagesPerCollection ?? 100;
    this.authPageSize = options.authPageSize ?? 1000;
    this.maxAuthPages = options.maxAuthPages ?? 100;
    if (!Number.isInteger(this.pageSize) || this.pageSize < 1 || this.pageSize > 500) {
      throw new RangeError("Deletion preflight page size must be between 1 and 500.");
    }
    if (!Number.isInteger(this.maxPagesPerCollection) || this.maxPagesPerCollection < 1 || this.maxPagesPerCollection > 1000) {
      throw new RangeError("Deletion preflight page limit must be between 1 and 1000.");
    }
    if (!Number.isInteger(this.authPageSize) || this.authPageSize < 1 || this.authPageSize > 1000) {
      throw new RangeError("Deletion preflight Auth page size must be between 1 and 1000.");
    }
    if (!Number.isInteger(this.maxAuthPages) || this.maxAuthPages < 1 || this.maxAuthPages > 1000) {
      throw new RangeError("Deletion preflight Auth page limit must be between 1 and 1000.");
    }
  }

  async load(
    uidInput: string,
    requester: AccountDeletionPreflightEvidence["requester"],
  ): Promise<AccountDeletionPreflightEvidence> {
    const uid = typeof uidInput === "string" ? uidInput.trim() : "";
    if (!uid || uid.length > 128 || !requester || typeof requester.authenticatedOwner !== "boolean"
      || typeof requester.recentlyReauthenticated !== "boolean") {
      throw new AccountDeletionPreflightLoadError("INVALID_PREFLIGHT_IDENTITY", "A valid authenticated account and re-authentication result are required.");
    }

    // Do not enumerate sensitive account, governance or financial inventories until
    // the caller has established owner authentication and recent re-authentication.
    if (!requester.authenticatedOwner || !requester.recentlyReauthenticated) {
      return {
        requester,
        inventory: {
          complete: false,
          privateDataEnumerationComplete: false,
          externalProcessorsReviewed: false,
          rewardFundingIdempotencyRecordCount: null,
          payoutBeneficiaryRecordCount: null,
          learningProgressRecordCount: null,
          editorialWorkflowRecordCount: null,
          editorialVersionRecordCount: null,
          editorialEventRecordCount: null,
          privateProfileRecordCount: null,
          fairPlayCaseRecordCount: null,
          creatorInvitationRecordCount: null,
          opportunityBriefRecordCount: null,
          opportunityResearchRecordCount: null,
          opportunityOfferVersionRecordCount: null,
          opportunityArtifactRecordCount: null,
          opportunityReviewRecordCount: null,
          opportunityMarketTestRecordCount: null,
          opportunityFeedbackRecordCount: null,
          peerReviewAssignmentRecordCount: null,
          peerReviewSubmissionRecordCount: null,
          artifactFileRecordCount: null,
          aiWorkItemRecordCount: null,
          coachConversationRecordCount: null,
          communityPostRecordCount: null,
          communityCommentRecordCount: null,
          communityReportRecordCount: null,
          communityModerationEventRecordCount: null,
          legalHoldStatus: "UNKNOWN",
        },
        roles: { isLastAdministrator: null, assignedGovernanceRoleCount: null },
        creatorContent: { publishedQuizCount: null, unresolvedSharedContentCount: null },
        participation: { activeAttemptCount: null, openDisputeCount: null },
        finance: {
          pendingFundingCount: null,
          pendingRefundCount: null,
          chargebackCount: null,
          unpaidRewardCount: null,
          pendingPayoutCount: null,
          unresolvedWinnerClaimCount: null,
        },
      };
    }

    const [
      quizzes, attempts, disputes, funding, refunds, payouts, confirmedWinnerClaims,
      provisionalWinnerClaims, fundingIdempotencyRecords, payoutBeneficiaries, privateProfileRecords,
      fairPlayCases, creatorInvitations, opportunityBriefs, opportunityResearch, opportunityOffers,
      opportunityArtifacts, opportunityReviews, opportunityMarketTests, opportunityFeedback,
      peerReviewAssignmentsOwned, peerReviewAssignmentsReceived, peerReviewSubmissionsOwned, peerReviewSubmissionsAuthored,
      artifactFiles, learningProgress, editorialWorkflows, editorialVersionsAuthored, editorialVersionsReviewed, editorialVersionsPublished, editorialEvents, aiWorkItems, coachConversations, communityPosts, communityComments, communityReports, communityModerationEvents, roleAssignment, authInventory,
    ] = await Promise.all([
      this.readAllOwned("quizzes", "creatorId", uid),
      this.readAllOwned("quiz_attempts", "userId", uid),
      this.readAllOwned("reward_disputes", "submittedBy", uid),
      this.readAllOwned("reward_funding", "creatorId", uid),
      this.readAllOwned("reward_refunds", "creatorId", uid),
      this.readAllOwned("reward_payouts", "winnerUserId", uid),
      this.readAllOwned("reward_challenge_claims", "confirmedWinnerUserId", uid),
      this.readAllOwned("reward_challenge_claims", "provisionalWinnerUserId", uid),
      this.readAllOwned("reward_funding_idempotency", "userId", uid),
      this.readAllOwned("reward_payout_private", "userId", uid),
      this.readAllOwnedSubcollection("users", uid, "private", "uid", uid),
      this.readAllOwned("fairplay_cases", "userId", uid),
      this.readAllOwned("quiz_invitations", "creatorId", uid),
      this.readAllOwned("upshift_opportunities", "uid", uid),
      this.readAllOwned("upshift_research_evidence", "uid", uid),
      this.readAllOwned("upshift_offer_versions", "uid", uid),
      this.readAllOwned("upshift_sample_artifacts", "uid", uid),
      this.readAllOwned("upshift_artifact_reviews", "uid", uid),
      this.readAllOwned("upshift_market_tests", "uid", uid),
      this.readAllOwned("upshift_market_feedback", "uid", uid),
      this.readAllOwned("upshift_peer_review_assignments", "ownerUid", uid),
      this.readAllOwned("upshift_peer_review_assignments", "reviewerUid", uid),
      this.readAllOwned("upshift_peer_review_submissions", "ownerUid", uid),
      this.readAllOwned("upshift_peer_review_submissions", "reviewerUid", uid),
      this.readAllOwned("upshift_artifact_files", "ownerUid", uid),
      this.readAllOwned("upshift_learning_progress", "uid", uid),
      this.readAllOwned("upshift_editorial_workflows", "editorUid", uid),
      this.readAllOwned("upshift_editorial_versions", "authorUid", uid),
      this.readAllOwned("upshift_editorial_versions", "reviewerUid", uid),
      this.readAllOwned("upshift_editorial_versions", "publishedBy", uid),
      this.readAllOwned("upshift_editorial_events", "actorUid", uid),
      this.readAllOwned("upshift_ai_work_items", "ownerUid", uid),
      this.readAllOwned("upshift_coach_conversations", "ownerUid", uid),
      this.readAllOwned("upshift_community_posts", "ownerUid", uid),
      this.readAllOwned("upshift_community_comments", "ownerUid", uid),
      this.readAllOwned("upshift_community_reports", "reporterUid", uid),
      this.readAllOwned("upshift_community_moderation_events", "actorUid", uid),
      this.reader.getDocument("role_assignments", uid),
      this.readAuthUsers(uid),
    ]);
    const quizzesById = new Map(quizzes.map((quiz) => [quiz.id, quiz]));
    const fundingByQuiz = new Map(funding.map((record) => [
      String(record.data.quizId ?? record.id), record,
    ]));
    const winnerClaimsById = new Map<string, AccountDeletionInventoryRecord>();
    let winnerClaimInventoryConsistent = true;
    for (const claim of [...confirmedWinnerClaims, ...provisionalWinnerClaims]) {
      const quizId = typeof claim.data.quizId === "string" ? claim.data.quizId : "";
      if (!quizId || claim.id !== quizId || claim.data.quizId !== quizId
        || (claim.data.confirmedWinnerUserId !== uid && claim.data.provisionalWinnerUserId !== uid)
        || typeof claim.data.status !== "string" || !CLAIM_KNOWN_STATUSES.has(claim.data.status)) {
        winnerClaimInventoryConsistent = false;
        continue;
      }
      const existing = winnerClaimsById.get(claim.id);
      if (existing && JSON.stringify(existing.data) !== JSON.stringify(claim.data)) {
        winnerClaimInventoryConsistent = false;
        continue;
      }
      winnerClaimsById.set(claim.id, claim);
    }
    const winnerClaims = [...winnerClaimsById.values()];
    const claimsByQuiz = new Map(winnerClaims.map((claim) => [String(claim.data.quizId), claim]));
    const refundsByQuiz = new Map(refunds.map((record) => [
      String(record.data.quizId ?? record.id), record,
    ]));
    const creatorRewardRecords = await Promise.all(quizzes
      .filter((quiz) => quiz.data.challengeType === "REWARD")
      .map(async (quiz) => ({
        quiz,
        funding: fundingByQuiz.get(quiz.id) ?? null,
        refund: refundsByQuiz.get(quiz.id) ?? null,
        claim: await this.reader.getDocument("reward_challenge_claims", quiz.id),
        payout: await this.reader.getDocument("reward_payouts", `reward_payout_${quiz.id}`),
      })));
    const fundingAttemptsByQuiz = await Promise.all(funding.map(async (record) => ({
      quizId: record.data.quizId === undefined ? record.id : String(record.data.quizId),
      parent: record,
      attempts: await this.readAllOwnedSubcollection("reward_funding", record.id, "attempts", "creatorId", uid),
    })));
    const fundingAttemptsByQuizId = new Map(fundingAttemptsByQuiz.map((entry) => [entry.quizId, entry]));
    const participantAttemptsById = new Map(attempts.map((attempt) => [attempt.id, attempt]));
    const winnerRewardRecords = await Promise.all(winnerClaims.map(async (claim) => {
      const quizId = String(claim.data.quizId ?? claim.id);
      const [quiz, fundingRecord] = await Promise.all([
        this.reader.getDocument("quizzes", quizId),
        this.reader.getDocument("reward_funding", quizId),
      ]);
      return { claim, quiz, fundingRecord };
    }));
    for (const entry of winnerRewardRecords) {
      const claim = entry.claim.data;
      const quizId = String(claim.quizId ?? entry.claim.id);
      const reward = entry.quiz?.data.rewardChallenge;
      const status = String(claim.status ?? "");
      const expectedRewardStatus = status === "RESERVED" || status === "AWAITING_REVIEW"
        ? "WINNER_PENDING_VERIFICATION"
        : status === "CONFIRMED" ? "AWARDED" : status === "SETTLED" ? "PAID" : null;
      const winnerId = status === "CONFIRMED" || status === "SETTLED"
        ? claim.confirmedWinnerUserId : claim.provisionalWinnerUserId;
      const winnerAttemptId = status === "CONFIRMED" || status === "SETTLED"
        ? claim.confirmedWinnerAttemptId : claim.provisionalWinnerAttemptId;
      const expectedAttemptStatus = status === "RESERVED" || status === "AWAITING_REVIEW" ? "SUBMITTED" : "VERIFIED";
      const winnerAttempt = typeof winnerAttemptId === "string"
        ? participantAttemptsById.get(winnerAttemptId) : null;
      const fundingRecord = entry.fundingRecord?.data;
      if (!entry.quiz || entry.quiz.id !== quizId || entry.quiz.data.challengeType !== "REWARD"
        || typeof entry.quiz.data.creatorId !== "string" || !isRecord(reward)
        || !fundingRecord || fundingRecord.quizId !== quizId
        || fundingRecord.creatorId !== entry.quiz.data.creatorId || fundingRecord.status !== "VERIFIED"
        || reward.fundingStatus !== "VERIFIED" || reward.status !== expectedRewardStatus
        || !Number.isSafeInteger(claim.amountMinor) || claim.amountMinor !== reward.amountMinor
        || claim.amountMinor !== fundingRecord.amountMinor || claim.currency !== reward.currency
        || claim.currency !== fundingRecord.currency || winnerId !== uid
        || typeof winnerAttemptId !== "string" || !winnerAttempt
        || winnerAttempt.data.userId !== uid || winnerAttempt.data.quizId !== quizId
        || winnerAttempt.data.status !== expectedAttemptStatus) {
        winnerClaimInventoryConsistent = false;
        break;
      }
    }
    let rewardFundingIdempotencyRecordCount: number | null = fundingIdempotencyRecords.length;
    for (const record of fundingIdempotencyRecords) {
      const quizId = typeof record.data.quizId === "string" ? record.data.quizId : "";
      const attemptId = typeof record.data.attemptId === "string" ? record.data.attemptId : "";
      const fundingEntry = fundingAttemptsByQuizId.get(quizId);
      if (record.data.userId !== uid || !quizId || !attemptId
        || !fundingEntry || !fundingEntry.attempts.some((attempt) => attempt.id === attemptId)
        || typeof record.data.idempotencyKey !== "string" || !record.data.idempotencyKey.trim()) {
        rewardFundingIdempotencyRecordCount = null;
        break;
      }
    }
    let payoutBeneficiaryRecordCount: number | null = payoutBeneficiaries.length;
    for (const beneficiary of payoutBeneficiaries) {
      const quizId = typeof beneficiary.data.quizId === "string" ? beneficiary.data.quizId : "";
      const claim = claimsByQuiz.get(quizId);
      if (!quizId || beneficiary.id !== quizId || beneficiary.data.userId !== uid
        || !claim || claim.data.confirmedWinnerUserId !== uid
        || !["CONFIRMED", "SETTLED"].includes(String(claim.data.status))) {
        payoutBeneficiaryRecordCount = null;
        break;
      }
    }

    const publishedQuizCount = quizzes.filter((record) => QUIZ_PUBLISHED_STATUSES.has(String(record.data.status))).length;
    const unresolvedSharedContentCount = quizzes.length
      + communityPosts.filter((record) => record.data.status === "published" && record.data.visibility === "members").length
      + communityComments.filter((record) => record.data.status === "published").length;

    let activeAttemptCount: number | null = 0;
    for (const attempt of attempts) {
      const status = attempt.data.status;
      if (typeof status !== "string" || !ATTEMPT_KNOWN_STATUSES.has(status)) {
        activeAttemptCount = null;
        break;
      }
      // Admin preview attempts are privileged testing artifacts, not live
      // participant sessions that should block the account owner's deletion.
      if (attempt.data.isAdminPreview === true) continue;
      if (status === "IN_PROGRESS") activeAttemptCount += 1;
    }

    let openDisputeCount: number | null = 0;
    for (const dispute of disputes) {
      const status = dispute.data.status;
      if (typeof status !== "string" || !DISPUTE_KNOWN_STATUSES.has(status)) {
        openDisputeCount = null;
        break;
      }
      if (status === "OPEN") openDisputeCount += 1;
    }

    let assignedGovernanceRoleCount: number | null = null;
    const assignedRoles = roleAssignment
      ? roleAssignment.data.uid === undefined || roleAssignment.data.uid === uid
        ? roleAssignment.data.roles
        : null
      : [];
    if (Array.isArray(assignedRoles) && assignedRoles.every((role) => typeof role === "string" && MANAGED_ROLES.has(role))) {
      const firestoreRoles = [...new Set(assignedRoles as string[])].sort();
      const authRoles = authInventory.currentManagedRoles;
      if (authRoles && firestoreRoles.length === authRoles.length
        && firestoreRoles.every((role, index) => role === authRoles[index])) {
        assignedGovernanceRoleCount = firestoreRoles.length;
      }
    }

    let pendingFundingCount: number | null = 0;
    for (const entry of fundingAttemptsByQuiz) {
      const parentStatus = entry.parent.data.status;
      if (typeof parentStatus !== "string" || !FUNDING_PARENT_KNOWN_STATUSES.has(parentStatus)) {
        pendingFundingCount = null;
        break;
      }
      const parentQuiz = quizzesById.get(entry.quizId);
      const reward = parentQuiz?.data.rewardChallenge;
      if (!parentQuiz || parentQuiz.data.challengeType !== "REWARD" || !isRecord(reward)
        || entry.parent.data.quizId !== entry.quizId || entry.parent.data.creatorId !== uid
        || reward.fundingStatus !== parentStatus
        || !Number.isSafeInteger(entry.parent.data.amountMinor)
        || entry.parent.data.amountMinor !== reward.amountMinor
        || entry.parent.data.currency !== reward.currency) {
        pendingFundingCount = null;
        break;
      }
      const currentAttemptId = entry.parent.data.currentAttemptId;
      const activeAttempts = entry.attempts.filter((attempt) => {
        const status = attempt.data.status;
        return typeof status === "string"
          && ["CREATED", "CHECKOUT_CREATED", "AWAITING_PAYMENT", "RECONCILIATION_REQUIRED"].includes(status);
      });
      for (const attempt of entry.attempts) {
        if (typeof attempt.data.status !== "string" || !FUNDING_ATTEMPT_KNOWN_STATUSES.has(attempt.data.status)
          || attempt.data.quizId !== entry.quizId || attempt.data.creatorId !== uid
          || (attempt.data.id !== undefined && attempt.data.id !== attempt.id)) {
          pendingFundingCount = null;
          break;
        }
      }
      if (pendingFundingCount === null) break;
      if (typeof currentAttemptId === "string" && currentAttemptId.length > 0) {
        const currentAttempt = entry.attempts.find((attempt) => attempt.id === currentAttemptId);
        if (!currentAttempt) {
          pendingFundingCount = null;
          break;
        }
        if (parentStatus === "PENDING" || parentStatus === "RECONCILIATION_REQUIRED") {
          if (!["CREATED", "CHECKOUT_CREATED", "AWAITING_PAYMENT", "RECONCILIATION_REQUIRED"].includes(String(currentAttempt.data.status))) {
            pendingFundingCount = null;
            break;
          }
          pendingFundingCount += 1;
        } else if (parentStatus === "VERIFIED" && currentAttempt.data.status !== "VERIFIED") {
          pendingFundingCount = null;
          break;
        }
      } else if (activeAttempts.length > 0) {
        // An active/ambiguous attempt without the parent's current pointer is inconsistent.
        pendingFundingCount = null;
        break;
      } else if (parentStatus === "RECONCILIATION_REQUIRED") {
        pendingFundingCount += 1;
      }
    }

    let pendingRefundCount: number | null = 0;
    for (const refund of refunds) {
      const status = refund.data.status;
      const quizId = typeof refund.data.quizId === "string" ? refund.data.quizId : "";
      const fundingRecord = fundingByQuiz.get(quizId);
      const quiz = quizzesById.get(quizId);
      const reward = quiz?.data.rewardChallenge;
      if (!quiz || quiz.data.challengeType !== "REWARD" || !isRecord(reward)
        || refund.data.creatorId !== uid || !quizId || !fundingRecord
        || fundingRecord.data.quizId !== quizId || fundingRecord.data.creatorId !== uid
        || refund.data.originalProviderReference !== fundingRecord.data.providerReference
        || refund.data.amountMinor !== fundingRecord.data.amountMinor
        || refund.data.currency !== fundingRecord.data.currency
        || refund.data.provider !== fundingRecord.data.provider
        || typeof status !== "string" || !REFUND_KNOWN_STATUSES.has(status)) {
        pendingRefundCount = null;
        break;
      }
      if (status === "REFUNDED") {
        if (fundingRecord.data.status !== "REFUNDED"
          || reward.status !== "REFUNDED" || reward.fundingStatus !== "REFUNDED") {
          pendingRefundCount = null;
          break;
        }
      } else {
        const expectedFundingStatus = status === "PENDING" || status === "REFUND_PENDING"
          ? "REFUND_PENDING" : "RECONCILIATION_REQUIRED";
        if (fundingRecord.data.status !== expectedFundingStatus
          || reward.status !== "REFUND_PENDING"
          || reward.fundingStatus !== expectedFundingStatus) {
          pendingRefundCount = null;
          break;
        }
        pendingRefundCount += 1;
      }
    }
    for (const [quizId, fundingRecord] of fundingByQuiz) {
      if (pendingRefundCount === null) break;
      const reward = quizzesById.get(quizId)?.data.rewardChallenge;
      const refund = refundsByQuiz.get(quizId);
      if (["REFUND_PENDING", "REFUNDED"].includes(String(fundingRecord.data.status))) {
        if (!refund || !isRecord(reward)
          || (fundingRecord.data.status === "REFUNDED"
            ? reward.status !== "REFUNDED" || reward.fundingStatus !== "REFUNDED"
            : reward.status !== "REFUND_PENDING" || reward.fundingStatus !== fundingRecord.data.status)) {
          pendingRefundCount = null;
          break;
        }
      }
    }

    let pendingPayoutCount: number | null = 0;
    if (!winnerClaimInventoryConsistent) pendingPayoutCount = null;
    const payoutQuizIds = new Set<string>();
    for (const payout of payouts) {
      if (pendingPayoutCount === null) break;
      const quizId = typeof payout.data.quizId === "string" ? payout.data.quizId : "";
      const status = payout.data.status;
      if (!quizId || payoutQuizIds.has(quizId) || typeof status !== "string" || !PAYOUT_KNOWN_STATUSES.has(status)) {
        pendingPayoutCount = null;
        break;
      }
      payoutQuizIds.add(quizId);
      const claim = claimsByQuiz.get(quizId);
      if (!claim || claim.data.quizId !== quizId || claim.data.confirmedWinnerUserId !== uid
        || typeof claim.data.confirmedWinnerAttemptId !== "string" || !claim.data.confirmedWinnerAttemptId
        || payout.data.claimId !== claim.id
        || payout.data.amountMinor !== claim.data.amountMinor || payout.data.currency !== claim.data.currency
        || typeof claim.data.status !== "string" || !CLAIM_KNOWN_STATUSES.has(claim.data.status)) {
        pendingPayoutCount = null;
        break;
      }
      if (status === "PAID") {
        if (claim.data.status !== "SETTLED") {
          pendingPayoutCount = null;
          break;
        }
      } else {
        if (claim.data.status === "SETTLED") {
          pendingPayoutCount = null;
          break;
        }
        pendingPayoutCount += 1;
      }
    }
    for (const claim of confirmedWinnerClaims) {
      if (pendingPayoutCount === null) break;
      const quizId = String(claim.data.quizId ?? claim.id);
      const status = claim.data.status;
      if (typeof status !== "string" || !CLAIM_KNOWN_STATUSES.has(status)
        || claim.data.confirmedWinnerUserId !== uid
        || !["CONFIRMED", "SETTLED"].includes(status)) {
        pendingPayoutCount = null;
        break;
      }
      if (status === "CONFIRMED" && !payoutQuizIds.has(quizId)) {
        // A confirmed winner with no payout ledger is a known unpaid obligation.
        pendingPayoutCount += 1;
      } else if (status === "SETTLED" && !payoutQuizIds.has(quizId)) {
        // A settled claim without its payout ledger cannot be verified as settled.
        pendingPayoutCount = null;
        break;
      }
    }

    let unresolvedWinnerClaimCount: number | null = winnerClaimInventoryConsistent ? 0 : null;
    for (const claim of provisionalWinnerClaims) {
      if (unresolvedWinnerClaimCount === null) break;
      const status = claim.data.status;
      if (claim.id !== claim.data.quizId || claim.data.quizId === undefined
        || claim.data.provisionalWinnerUserId !== uid
        || typeof status !== "string" || !CLAIM_KNOWN_STATUSES.has(status)) {
        unresolvedWinnerClaimCount = null;
        break;
      }
      if (status === "RESERVED" || status === "AWAITING_REVIEW") {
        unresolvedWinnerClaimCount += 1;
      } else if (["CONFIRMED", "SETTLED"].includes(status)) {
        if (claim.data.confirmedWinnerUserId !== uid) {
          unresolvedWinnerClaimCount = null;
          break;
        }
      } else {
        unresolvedWinnerClaimCount = null;
        break;
      }
    }

    let unpaidRewardCount: number | null = 0;
    for (const entry of creatorRewardRecords) {
      const reward = isRecord(entry.quiz.data.rewardChallenge) ? entry.quiz.data.rewardChallenge : null;
      const challengeStatus = reward?.status;
      if (!reward || typeof challengeStatus !== "string" || !REWARD_CHALLENGE_KNOWN_STATUSES.has(challengeStatus)) {
        unpaidRewardCount = null;
        break;
      }
      const claim = entry.claim?.data;
      const payout = entry.payout?.data;
      if (!claim) {
        if (["WINNER_PENDING_VERIFICATION", "AWARDED", "PAID"].includes(challengeStatus)) {
          unpaidRewardCount = null;
          break;
        }
        continue;
      }
      if (entry.claim?.id !== entry.quiz.id || claim.quizId !== entry.quiz.id
        || claim.amountMinor !== reward.amountMinor || claim.currency !== reward.currency
        || typeof claim.status !== "string" || !CLAIM_KNOWN_STATUSES.has(claim.status)) {
        unpaidRewardCount = null;
        break;
      }
      if (claim.status === "CONFIRMED" || claim.status === "SETTLED") {
        const fundingRecord = entry.funding?.data;
        if (!fundingRecord || fundingRecord.quizId !== entry.quiz.id
          || fundingRecord.creatorId !== uid || fundingRecord.status !== "VERIFIED"
          || fundingRecord.amountMinor !== reward.amountMinor
          || fundingRecord.currency !== reward.currency
          || reward.fundingStatus !== "VERIFIED") {
          unpaidRewardCount = null;
          break;
        }
      }
      if (claim.status === "CONFIRMED") {
        if (typeof claim.confirmedWinnerUserId !== "string" || !claim.confirmedWinnerUserId
          || typeof claim.confirmedWinnerAttemptId !== "string" || !claim.confirmedWinnerAttemptId) {
          unpaidRewardCount = null;
          break;
        }
        if (!payout) {
          unpaidRewardCount += 1;
          continue;
        }
        if (payout.quizId !== entry.quiz.id || payout.claimId !== entry.claim.id
          || payout.winnerUserId !== claim.confirmedWinnerUserId
          || payout.amountMinor !== claim.amountMinor || payout.currency !== claim.currency
          || typeof payout.status !== "string" || !PAYOUT_KNOWN_STATUSES.has(payout.status)) {
          unpaidRewardCount = null;
          break;
        }
        if (payout.status !== "PAID") unpaidRewardCount += 1;
        else {
          // A paid ledger without the claim's terminal settlement marker is inconsistent.
          unpaidRewardCount = null;
          break;
        }
      } else if (claim.status === "SETTLED") {
        if (!payout || payout.quizId !== entry.quiz.id || payout.claimId !== entry.claim.id
          || payout.winnerUserId !== claim.confirmedWinnerUserId
          || payout.amountMinor !== claim.amountMinor || payout.currency !== claim.currency
          || payout.status !== "PAID" || challengeStatus !== "PAID") {
          unpaidRewardCount = null;
          break;
        }
      } else if (["AWARDED", "PAID"].includes(challengeStatus)) {
        unpaidRewardCount = null;
        break;
      }
    }

    const isLastAdministrator = authInventory.isLastAdministrator;

    return {
      requester,
      inventory: {
        complete: false,
        privateDataEnumerationComplete: false,
        externalProcessorsReviewed: false,
        rewardFundingIdempotencyRecordCount,
        payoutBeneficiaryRecordCount,
        privateProfileRecordCount: privateProfileRecords.length,
        fairPlayCaseRecordCount: fairPlayCases.length,
        creatorInvitationRecordCount: creatorInvitations.length,
        opportunityBriefRecordCount: opportunityBriefs.length,
        opportunityResearchRecordCount: opportunityResearch.length,
        opportunityOfferVersionRecordCount: opportunityOffers.length,
        opportunityArtifactRecordCount: opportunityArtifacts.length,
        opportunityReviewRecordCount: opportunityReviews.length,
        opportunityMarketTestRecordCount: opportunityMarketTests.length,
        opportunityFeedbackRecordCount: opportunityFeedback.length,
        peerReviewAssignmentRecordCount: new Set([...peerReviewAssignmentsOwned, ...peerReviewAssignmentsReceived].map((record) => record.id)).size,
        peerReviewSubmissionRecordCount: new Set([...peerReviewSubmissionsOwned, ...peerReviewSubmissionsAuthored].map((record) => record.id)).size,
        artifactFileRecordCount: artifactFiles.length,
        aiWorkItemRecordCount: aiWorkItems.length,
        coachConversationRecordCount: coachConversations.length,
        communityPostRecordCount: communityPosts.length,
        communityCommentRecordCount: communityComments.length,
        communityReportRecordCount: communityReports.length,
        communityModerationEventRecordCount: communityModerationEvents.length,
        learningProgressRecordCount: learningProgress.length,
        editorialWorkflowRecordCount: editorialWorkflows.length,
        editorialVersionRecordCount: new Set([...editorialVersionsAuthored, ...editorialVersionsReviewed, ...editorialVersionsPublished].map((record) => record.id)).size,
        editorialEventRecordCount: editorialEvents.length,
        legalHoldStatus: "UNKNOWN",
      },
      roles: { isLastAdministrator, assignedGovernanceRoleCount },
      creatorContent: { publishedQuizCount, unresolvedSharedContentCount },
      participation: { activeAttemptCount, openDisputeCount },
      // The current repository does not expose a complete, user-scoped
      // transaction/chargeback ledger or every nested provider attempt.
      // Keep these unknown rather than interpreting absent queries as zero.
      finance: {
        pendingFundingCount,
        pendingRefundCount,
        chargebackCount: null,
        // Creator-side reward liabilities are counted only when the creator's quiz,
        // confirmed winner claim and payout ledger reconcile exactly.
        unpaidRewardCount,
        pendingPayoutCount,
        unresolvedWinnerClaimCount,
      },
    };
  }

  private async readAllOwned(collection: string, ownerField: string, uid: string): Promise<AccountDeletionInventoryRecord[]> {
    const records: AccountDeletionInventoryRecord[] = [];
    const seen = new Set<string>();
    let cursor: AccountDeletionInventoryCursor | null = null;
    for (let pageNumber = 0; pageNumber <= this.maxPagesPerCollection; pageNumber += 1) {
      const page = await this.reader.getOwnedPage(collection, ownerField, uid, this.pageSize, cursor);
      if (!page || !Array.isArray(page.records) || page.records.length > this.pageSize) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_INVALID", `The preflight reader returned an invalid page for ${collection}.`);
      }
      if (page.records.length === 0 && page.nextCursor !== null) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_CURSOR_INVALID", `An empty page for ${collection} cannot have a continuation cursor.`);
      }
      if (page.nextCursor && page.records.length !== this.pageSize) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_CURSOR_INVALID", `A partial page for ${collection} cannot have a continuation cursor.`);
      }
      for (const record of page.records) {
        if (!record || typeof record.id !== "string" || !record.id.trim() || !isRecord(record.data)) {
          throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_INVALID", `The preflight reader returned a malformed record for ${collection}.`);
        }
        if (record.data[ownerField] !== uid) {
          throw new AccountDeletionPreflightLoadError("PREFLIGHT_OWNER_MISMATCH", `An owner mismatch was detected in ${collection}.`);
        }
        if (seen.has(record.id)) {
          throw new AccountDeletionPreflightLoadError("PREFLIGHT_DUPLICATE_RECORD", `A duplicate document was returned from ${collection}.`);
        }
        seen.add(record.id);
        records.push(record);
      }
      if (!page.nextCursor) return records;
      const last = page.records.at(-1);
      if (!last || page.nextCursor.id !== last.id || page.nextCursor.id === cursor?.id) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_CURSOR_INVALID", `The preflight reader returned an invalid cursor for ${collection}.`);
      }
      if (pageNumber === this.maxPagesPerCollection) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_LIMIT_EXCEEDED", `The ${collection} inventory exceeds the configured page limit.`);
      }
      cursor = page.nextCursor;
    }
    throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_LIMIT_EXCEEDED", `The ${collection} inventory could not be completed.`);
  }

  private async readAllOwnedSubcollection(
    parentCollection: string,
    parentId: string,
    subcollection: string,
    ownerField: string,
    uid: string,
  ): Promise<AccountDeletionInventoryRecord[]> {
    const records: AccountDeletionInventoryRecord[] = [];
    const seen = new Set<string>();
    let cursor: AccountDeletionInventoryCursor | null = null;
    const collectionLabel = `${parentCollection}/${parentId}/${subcollection}`;
    for (let pageNumber = 0; pageNumber <= this.maxPagesPerCollection; pageNumber += 1) {
      const page = await this.reader.getOwnedSubcollectionPage(
        parentCollection, parentId, subcollection, ownerField, uid, this.pageSize, cursor,
      );
      if (!page || !Array.isArray(page.records) || page.records.length > this.pageSize) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_INVALID", `The preflight reader returned an invalid page for ${collectionLabel}.`);
      }
      if (page.records.length === 0 && page.nextCursor !== null) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_CURSOR_INVALID", `An empty page for ${collectionLabel} cannot have a continuation cursor.`);
      }
      if (page.nextCursor && page.records.length !== this.pageSize) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_CURSOR_INVALID", `A partial page for ${collectionLabel} cannot have a continuation cursor.`);
      }
      for (const record of page.records) {
        if (!record || typeof record.id !== "string" || !record.id.trim() || !isRecord(record.data)) {
          throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_INVALID", `The preflight reader returned a malformed record for ${collectionLabel}.`);
        }
        if (record.data[ownerField] !== uid) {
          throw new AccountDeletionPreflightLoadError("PREFLIGHT_OWNER_MISMATCH", `An owner mismatch was detected in ${collectionLabel}.`);
        }
        if (seen.has(record.id)) {
          throw new AccountDeletionPreflightLoadError("PREFLIGHT_DUPLICATE_RECORD", `A duplicate document was returned from ${collectionLabel}.`);
        }
        seen.add(record.id);
        records.push(record);
      }
      if (!page.nextCursor) return records;
      const last = page.records.at(-1);
      if (!last || page.nextCursor.id !== last.id || page.nextCursor.id === cursor?.id) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_CURSOR_INVALID", `The preflight reader returned an invalid cursor for ${collectionLabel}.`);
      }
      if (pageNumber === this.maxPagesPerCollection) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_LIMIT_EXCEEDED", `The ${collectionLabel} inventory exceeds the configured page limit.`);
      }
      cursor = page.nextCursor;
    }
    throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_LIMIT_EXCEEDED", `The ${collectionLabel} inventory could not be completed.`);
  }

  private async readAuthUsers(uid: string): Promise<{
    isLastAdministrator: boolean | null;
    currentManagedRoles: string[] | null;
  }> {
    let pageToken: string | undefined;
    let pageCount = 0;
    let currentUser: UserRecord | undefined;
    let anotherAdministrator = false;
    let foundAdmin = false;
    let currentManagedRoles: string[] | null = null;
    do {
      if (pageCount >= this.maxAuthPages) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_AUTH_PAGE_LIMIT_EXCEEDED", "The Firebase Auth account inventory exceeds the configured page limit.");
      }
      const page = await this.reader.listAuthUsers(this.authPageSize, pageToken);
      if (!page || !Array.isArray(page.users)) {
        throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_INVALID", "Firebase Auth returned an invalid account inventory page.");
      }
      for (const user of page.users) {
        if (!user || typeof user.uid !== "string" || !user.uid) {
          throw new AccountDeletionPreflightLoadError("PREFLIGHT_PAGE_INVALID", "Firebase Auth returned a malformed account record.");
        }
        const claims = user.customClaims ?? {};
        const roles = Array.isArray(claims.roles) ? claims.roles : [];
        const isAdmin = claims.admin === true || roles.includes("ADMIN");
        if (user.uid === uid) {
          currentUser = user;
          foundAdmin = isAdmin;
          currentManagedRoles = [...new Set(roles.filter((role): role is string =>
            typeof role === "string" && MANAGED_ROLES.has(role)))].sort();
          if (claims.admin === true && !currentManagedRoles.includes("ADMIN")) {
            currentManagedRoles.push("ADMIN");
            currentManagedRoles.sort();
          }
        } else if (isAdmin) {
          anotherAdministrator = true;
        }
      }
      pageToken = page.pageToken;
      pageCount += 1;
    } while (pageToken);

    if (!currentUser) return { isLastAdministrator: null, currentManagedRoles: null };
    return {
      isLastAdministrator: foundAdmin ? !anotherAdministrator : false,
      currentManagedRoles,
    };
  }
}
