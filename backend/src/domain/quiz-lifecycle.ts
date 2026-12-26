import { randomBytes, randomUUID } from "node:crypto";
import { isLearningLessonId } from "./learning.js";
import {
  DEFAULT_INSTANT_WINDOW_DURATION_MS,
  MAX_INSTANT_WINDOW_DURATION_MS,
  MIN_INSTANT_START_LEAD_MS,
  type CompetitionMode,
  type ReviewMode,
  type WinnerPolicy,
} from "./admin-instant-competition.js";

export const QUIZ_STATUSES = [
  "DRAFT", "SUBMITTED_FOR_REVIEW", "REVIEW_IN_PROGRESS", "CHANGES_REQUESTED",
  "APPROVED", "PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED",
  "LIVE", "COMPLETED", "RESULTS_FINALIZED", "SUSPENDED", "CANCELLED",
] as const;
export type QuizStatus = typeof QUIZ_STATUSES[number];
export type ReviewDecision = "APPROVED" | "CHANGES_REQUESTED";
export type ModerationDecision = "SUSPENDED" | "ESCALATED";

export interface QuizQuestionInput {
  id?: string;
  prompt: string;
  options: string[];
  difficulty: "FOUNDATIONAL" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
  timerSeconds?: number;
  categoryTag?: string;
  imageUrl?: string;
  sourceBankId?: string;
  /** Immutable canonical library source selected by the creator. */
  sourceMasterQuestionId?: string;
  sourceMasterQuestionVersion?: number;
  includeInPool?: boolean;
  correctOptionIndex: number;
  explanation: string;
  sourceReference: string;
}

export interface CreateQuizInput {
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  difficulty: "FOUNDATIONAL" | "INTERMEDIATE" | "ADVANCED" | "EXPERT";
  visibility: "PUBLIC" | "PRIVATE";
  startTimeMs: number;
  closingTimeMs?: number;
  questionTimerSeconds: number;
  entryFeeMinor: number;
  currency: string;
  prizeSplit: { firstPercent: number; secondPercent: number; thirdPercent: number };
  scoringConfig: { pointsPerCorrect: number; negativeMarking: number; tieBreakerRule: "FASTEST_TOTAL_TIME" | "EARLIEST_SUBMISSION" | "MODERATOR_REVIEW" };
  tags: string[];
  sponsors?: Array<{ name: string; websiteUrl?: string }>;
  reviewerId: string;
  reviewerName: string;
  inviteCode?: string;
  questions: QuizQuestionInput[];
  learningCourseIds?: string[];
  learningLessonIds?: string[];
  learningTopicIds?: string[];
  submitImmediately?: boolean;
  challengeType?: "STANDARD" | "REWARD";
  competitionMode?: CompetitionMode;
  reviewMode?: ReviewMode;
  winnerPolicy?: WinnerPolicy;
  zeroModeratorReviewAcknowledged?: boolean;
  rewardChallenge?: { amountMinor: number; currency: string; endsAtMs: number; winnerRule: "FIRST_PERFECT_SCORE" };
}

export type Validation<T> = { ok: true; value: T } | { ok: false; message: string };

export const QUESTION_SET_EDIT_LEAD_MS = 86_400_000;

export const MAX_QUESTION_SET_TRANSACTION_WRITES = 500;

/** Counts every write in the targeted question-set transaction before it starts mutating documents. */
export function calculateQuestionSetMutationWriteCount(input: {
  changedQuestionCount: number;
  removedQuestionCount: number;
  reorderedUnchangedQuestionCount: number;
  resubmittedForReview: boolean;
}): number {
  return input.changedQuestionCount * 2
    + input.removedQuestionCount * 2
    + input.reorderedUnchangedQuestionCount
    + 1 // quiz document
    + (input.resubmittedForReview ? 1 : 0) // review document
    + 1; // audit log
}

/** Enforces the hard 24-hour registration cutoff on the trusted server. */
export function computeEnforcedRegistrationDeadline(startTimeMs: unknown, requestedDeadlineMs?: unknown): number {
  const start = typeof startTimeMs === "number" ? startTimeMs : Number.NaN;
  if (!Number.isFinite(start) || start <= 0) return 0;
  const mandatoryCutoff = start - QUESTION_SET_EDIT_LEAD_MS;
  const requested = typeof requestedDeadlineMs === "number" && Number.isFinite(requestedDeadlineMs)
    ? requestedDeadlineMs
    : mandatoryCutoff;
  return Math.min(requested, mandatoryCutoff);
}
const QUESTION_SET_EDITABLE_STATUSES = new Set([
  "DRAFT", "CHANGES_REQUESTED", "SUBMITTED_FOR_REVIEW", "REVIEW_IN_PROGRESS",
  "APPROVED", "PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED",
]);

export function canEditQuizQuestionSet(
  status: unknown,
  creatorId: string,
  actorId: string,
  startTimeMs: number,
  nowMs: number,
  hasOfficialAttempt: boolean,
): boolean {
  return creatorId === actorId
    && QUESTION_SET_EDITABLE_STATUSES.has(String(status))
    && Number.isFinite(startTimeMs)
    && Number.isFinite(nowMs)
    && startTimeMs - nowMs > QUESTION_SET_EDIT_LEAD_MS
    && !hasOfficialAttempt;
}

export function resolveQuestionTimerSeconds(questionOverride: unknown, competitionDefault: unknown): number {
  const candidate = Number(questionOverride ?? competitionDefault ?? 15);
  return Math.min(60, Math.max(5, Number.isFinite(candidate) ? candidate : 15));
}

/** Each question receives its configured response time plus the 1s answer reveal
 * and 2s inter-question transition. The overall quiz deadline is anchored to
 * the scheduled start, not to when an individual participant enters.
 */
export const QUIZ_INTER_QUESTION_ALLOWANCE_SECONDS = 3;

export function calculateQuizDurationSeconds(questionTimerValues: unknown[], competitionDefault: unknown): number {
  if (questionTimerValues.length === 0) throw new Error("A quiz must contain at least one question.");
  const responseTimeSeconds = questionTimerValues.reduce<number>(
    (total, timer) => total + resolveQuestionTimerSeconds(timer, competitionDefault),
    0,
  );
  // Each non-final question gets a 1s reveal plus 2s transition; the final
  // answer still gets its 1s reveal but has no following-question transition.
  return responseTimeSeconds
    + Math.max(0, questionTimerValues.length - 1) * QUIZ_INTER_QUESTION_ALLOWANCE_SECONDS
    + 1;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown, min: number, max: number): value is string =>
  typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

export function validateCreateQuizInput(
  raw: unknown,
  creatorId?: string,
  options?: { isAdmin?: boolean; nowMs?: number },
): Validation<CreateQuizInput> {
  if (!isRecord(raw)) return { ok: false, message: "A quiz payload is required." };
  const q = raw;
  const nowMs = options?.nowMs ?? Date.now();
  const competitionMode: CompetitionMode =
    q.competitionMode === "ADMIN_INSTANT_COMPETITION" ? "ADMIN_INSTANT_COMPETITION" : "STANDARD";
  if (q.competitionMode !== undefined && q.competitionMode !== "STANDARD" && q.competitionMode !== "ADMIN_INSTANT_COMPETITION") {
    return { ok: false, message: "Competition mode is invalid." };
  }
  const isInstant = competitionMode === "ADMIN_INSTANT_COMPETITION";
  if (isInstant) {
    if (options?.isAdmin !== true) {
      return { ok: false, message: "Administrator privileges are required to publish a zero-review instant competition." };
    }
    if (q.zeroModeratorReviewAcknowledged !== true) {
      return { ok: false, message: "Confirm the zero-moderator-review acknowledgement before publishing an admin instant competition." };
    }
  }
  if (!isText(q.title, 5, 120)) return { ok: false, message: "Quiz title must be between 5 and 120 characters." };
  if (!isText(q.description, 10, 1200)) return { ok: false, message: "Quiz description must be between 10 and 1,200 characters." };
  if (!validId(q.categoryId) || !isText(q.categoryName, 2, 80)) return { ok: false, message: "A valid quiz category is required." };
  if (!(["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"] as string[]).includes(String(q.difficulty))) return { ok: false, message: "Invalid difficulty." };
  if (!(["PUBLIC", "PRIVATE"] as string[]).includes(String(q.visibility))) return { ok: false, message: "Invalid visibility." };
  if (isInstant) {
    if (!isInt(q.startTimeMs, nowMs + MIN_INSTANT_START_LEAD_MS, Number.MAX_SAFE_INTEGER)) {
      return { ok: false, message: "Scheduled UTC start time must be at least 1 minute in the future." };
    }
  } else if (!isInt(q.startTimeMs, nowMs + 86_400_000 + 1, Number.MAX_SAFE_INTEGER)) {
    return { ok: false, message: "Quiz start time must be more than 24 hours in the future." };
  }
  if (!isInt(q.questionTimerSeconds, 5, 60)) return { ok: false, message: "Question timer must be between 5 and 60 seconds." };
  if (!isInt(q.entryFeeMinor, 0, 10_000_000)) return { ok: false, message: "Entry fee is outside platform limits." };
  if (isInstant && q.entryFeeMinor !== 0) {
    return { ok: false, message: "Admin instant competitions must be free to enter while real-money payments are disabled." };
  }
  if (!isText(q.currency, 3, 6) || !/^[A-Za-z]{3}$/.test(q.currency)) return { ok: false, message: "A valid three-letter currency code is required." };
  if (q.learningTopicIds !== undefined && (!Array.isArray(q.learningTopicIds) || q.learningTopicIds.length > 30 ||
      !q.learningTopicIds.every(validId) || new Set(q.learningTopicIds).size !== q.learningTopicIds.length)) {
    return { ok: false, message: "Choose up to 30 unique, valid challenge topics." };
  }
  if (q.challengeType !== undefined && q.challengeType !== "STANDARD" && q.challengeType !== "REWARD") return { ok: false, message: "Challenge type is invalid." };
  if (isInstant && q.challengeType === "REWARD") {
    return { ok: false, message: "Admin instant competitions cannot enable real-money reward payouts." };
  }
  if (q.challengeType === "REWARD") {
    if (!isRecord(q.rewardChallenge) || !isInt(q.rewardChallenge.amountMinor, 1, 1_000_000_000_000)) return { ok: false, message: "Reward amount must be a positive whole number of minor currency units." };
    if (q.rewardChallenge.currency !== q.currency || typeof q.rewardChallenge.currency !== "string" || !/^[A-Za-z]{3}$/.test(q.rewardChallenge.currency)) return { ok: false, message: "Reward currency must match the challenge currency." };
    if (!isInt(q.rewardChallenge.endsAtMs, Number(q.startTimeMs) + 1, Number.MAX_SAFE_INTEGER)) return { ok: false, message: "Reward challenge expiry must be after its scheduled start." };
    if (q.rewardChallenge.winnerRule !== "FIRST_PERFECT_SCORE") return { ok: false, message: "Reward challenges must use the first-perfect-score winner rule." };
    if (q.entryFeeMinor !== 0) return { ok: false, message: "Reward challenges must be free to enter." };
  } else if (q.rewardChallenge !== undefined && q.rewardChallenge !== null) {
    return { ok: false, message: "Standard quizzes cannot include reward challenge settings." };
  }
  if (!isInstant) {
    if (!validId(q.reviewerId)) return { ok: false, message: "An independent reviewer assignment is required." };
    if (creatorId && q.reviewerId === creatorId) return { ok: false, message: "Creators cannot appoint themselves as reviewer." };
  }
  if (!isRecord(q.prizeSplit) || !isInt(q.prizeSplit.firstPercent, 0, 100) || !isInt(q.prizeSplit.secondPercent, 0, 100) || !isInt(q.prizeSplit.thirdPercent, 0, 100)) return { ok: false, message: "Prize split must use whole percentages." };
  const split = q.prizeSplit.firstPercent + q.prizeSplit.secondPercent + q.prizeSplit.thirdPercent;
  if (split !== 100 || q.prizeSplit.firstPercent < q.prizeSplit.secondPercent || q.prizeSplit.secondPercent < q.prizeSplit.thirdPercent) return { ok: false, message: "Prize split must total 100% and descend from first to third place." };
  if (!isRecord(q.scoringConfig) || !isInt(q.scoringConfig.pointsPerCorrect, 1, 1000) || !isInt(q.scoringConfig.negativeMarking, 0, 1000) || !(["FASTEST_TOTAL_TIME", "EARLIEST_SUBMISSION", "MODERATOR_REVIEW"] as string[]).includes(String(q.scoringConfig.tieBreakerRule))) return { ok: false, message: "Invalid scoring configuration." };
  if (!Array.isArray(q.tags) || q.tags.length > 20 || !q.tags.every((tag) => isText(tag, 1, 40))) return { ok: false, message: "Quiz tags are invalid." };
  if (q.sponsors !== undefined && (!Array.isArray(q.sponsors) || q.sponsors.length > 10 || q.sponsors.some((sponsor) => {
    if (!isRecord(sponsor) || !isText(sponsor.name, 2, 80)) return true;
    if (sponsor.websiteUrl === undefined || sponsor.websiteUrl === "") return false;
    if (typeof sponsor.websiteUrl !== "string" || sponsor.websiteUrl.length > 300) return true;
    try { const url = new URL(sponsor.websiteUrl); return url.protocol !== "https:" || !url.hostname || url.username !== "" || url.password !== ""; }
    catch { return true; }
  }))) return { ok: false, message: "Add up to 10 sponsors with valid names and optional HTTPS website links." };
  if (q.learningLessonIds !== undefined && (!Array.isArray(q.learningLessonIds) || q.learningLessonIds.length > 30 || !q.learningLessonIds.every((id) => validId(id)) || new Set(q.learningLessonIds).size !== q.learningLessonIds.length)) return { ok: false, message: "Learning links must contain up to 30 unique valid lesson IDs." };
  if (q.learningCourseIds !== undefined && (!Array.isArray(q.learningCourseIds) || q.learningCourseIds.length > 30 || !q.learningCourseIds.every((id) => validId(id)) || new Set(q.learningCourseIds).size !== q.learningCourseIds.length)) return { ok: false, message: "Learning links must contain up to 30 unique valid course IDs." };
  if (!Array.isArray(q.questions) || q.questions.length < 1 || q.questions.length > 200) return { ok: false, message: "A quiz must contain between 1 and 200 questions." };
  const suppliedQuestionIds = new Set<string>();
  const suppliedMasterQuestionRefs = new Set<string>();
  for (let i = 0; i < q.questions.length; i += 1) {
    const item = q.questions[i];
    if (!isRecord(item) || !isText(item.prompt, 5, 600)) return { ok: false, message: `Question ${i + 1}: prompt must be between 5 and 600 characters.` };
    if (item.id !== undefined) {
      if (!validId(item.id) || suppliedQuestionIds.has(item.id)) return { ok: false, message: `Question ${i + 1}: question identifier is invalid or duplicated.` };
      suppliedQuestionIds.add(item.id);
    }
    if (item.sourceBankId !== undefined && !validId(item.sourceBankId)) return { ok: false, message: `Question ${i + 1}: source bank reference is invalid.` };
    const hasMasterId = item.sourceMasterQuestionId !== undefined;
    const hasMasterVersion = item.sourceMasterQuestionVersion !== undefined;
    if (hasMasterId !== hasMasterVersion || (hasMasterId && (!validId(item.sourceMasterQuestionId) || !isInt(item.sourceMasterQuestionVersion, 1, Number.MAX_SAFE_INTEGER)))) {
      return { ok: false, message: `Question ${i + 1}: canonical library source reference is invalid.` };
    }
    if (hasMasterId) {
      const masterRef = `${String(item.sourceMasterQuestionId)}:${String(item.sourceMasterQuestionVersion)}`;
      if (suppliedMasterQuestionRefs.has(masterRef)) return { ok: false, message: `Question ${i + 1}: the same canonical library version cannot be added twice.` };
      suppliedMasterQuestionRefs.add(masterRef);
    }
    if (item.categoryTag !== undefined && !isText(item.categoryTag, 0, 60)) return { ok: false, message: `Question ${i + 1}: category tag is invalid.` };
    if (item.includeInPool !== undefined && typeof item.includeInPool !== "boolean") return { ok: false, message: `Question ${i + 1}: pool selection must be true or false.` };
    if (item.imageUrl !== undefined) {
      if (typeof item.imageUrl !== "string" || item.imageUrl.length > 2048) return { ok: false, message: `Question ${i + 1}: image URL is invalid.` };
      try { const imageUrl = new URL(item.imageUrl); if (imageUrl.protocol !== "https:") return { ok: false, message: `Question ${i + 1}: image URL must use HTTPS.` }; }
      catch { return { ok: false, message: `Question ${i + 1}: image URL is invalid.` }; }
    }
    if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 6 || !item.options.every((o) => isText(o, 1, 300)) || new Set(item.options.map((o) => String(o).trim().toLowerCase())).size !== item.options.length) return { ok: false, message: `Question ${i + 1}: provide 2–6 distinct non-empty options.` };
    if (!(["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"] as string[]).includes(String(item.difficulty))) return { ok: false, message: `Question ${i + 1}: invalid difficulty.` };
    if (item.timerSeconds !== undefined && !isInt(item.timerSeconds, 5, 60)) return { ok: false, message: `Question ${i + 1}: timer override must be between 5 and 60 seconds.` };
    if (!isInt(item.correctOptionIndex, 0, item.options.length - 1)) return { ok: false, message: `Question ${i + 1}: correct answer must reference an existing option.` };
    if (!isText(item.explanation, 0, 4000)) return { ok: false, message: `Question ${i + 1}: explanation is required and must be 4,000 characters or fewer.` };
    if (!isText(item.sourceReference, 1, 280)) return { ok: false, message: `Question ${i + 1}: source reference is required.` };
  }
  if (isInstant && q.closingTimeMs !== undefined && q.closingTimeMs !== null) {
    const durationSeconds = calculateQuizDurationSeconds(
      q.questions.map((item) => (isRecord(item) ? item.timerSeconds : undefined)),
      q.questionTimerSeconds,
    );
    const minClosingMs = Number(q.startTimeMs) + durationSeconds * 1000;
    const maxClosingMs = Number(q.startTimeMs) + MAX_INSTANT_WINDOW_DURATION_MS;
    if (!isInt(q.closingTimeMs, minClosingMs, maxClosingMs)) {
      return {
        ok: false,
        message: "Closing time must allow at least one complete sitting after the scheduled start and stay within 30 days.",
      };
    }
  }
  const value = {
    ...(q as unknown as CreateQuizInput),
    competitionMode,
    ...(isInstant ? {
      reviewMode: "ADMIN_ZERO_REVIEW" as const,
      winnerPolicy: "FIRST_PERFECT_COMPLETION" as const,
      reviewerId: "",
      reviewerName: "Zero Moderator Review (Admin Instant Publish)",
    } : {}),
  };
  return { ok: true, value };
}

export function createQuizDocument(input: CreateQuizInput, creator: { uid: string; displayName: string }, now: number) {
  const id = `quiz_${randomUUID().replace(/-/g, "")}`;
  const isInstant = input.competitionMode === "ADMIN_INSTANT_COMPETITION";
  const durationSeconds = calculateQuizDurationSeconds(input.questions.map((question) => question.timerSeconds), input.questionTimerSeconds);
  const closingTimeMs = isInstant
    ? (typeof input.closingTimeMs === "number" && Number.isSafeInteger(input.closingTimeMs)
      ? input.closingTimeMs
      : input.startTimeMs + Math.max(durationSeconds * 1000, DEFAULT_INSTANT_WINDOW_DURATION_MS))
    : input.startTimeMs + durationSeconds * 1000;
  const deadline = isInstant ? closingTimeMs : input.startTimeMs - 86_400_000;
  const endTimeMs = closingTimeMs;
  const questions = input.questions.map((question, index) => {
    const questionId = question.id && validId(question.id) ? question.id : `question_${randomUUID().replace(/-/g, "")}`;
    return {
      publicQuestion: {
        id: questionId, quizId: id, prompt: question.prompt.trim(),
        options: question.options.map((option) => option.trim()),
        difficulty: question.difficulty, ...(question.timerSeconds !== undefined ? { timerSeconds: question.timerSeconds } : {}),
        orderIndex: index, categoryTag: question.categoryTag?.trim().slice(0, 60) || "General",
        ...(question.imageUrl ? { imageUrl: question.imageUrl } : {}),
        ...(question.sourceBankId ? { sourceBankId: question.sourceBankId } : {}),
        ...(question.sourceMasterQuestionId ? {
          sourceMasterQuestionId: question.sourceMasterQuestionId,
          sourceMasterQuestionVersion: question.sourceMasterQuestionVersion,
        } : {}),
        includeInPool: question.includeInPool !== false,
      },
      answerKey: {
        questionId, quizId: id, correctOptionIndex: question.correctOptionIndex,
        explanation: question.explanation.trim(), sourceReference: question.sourceReference.trim(),
      },
    };
  });
  const quiz = {
    id,
    challengeType: !isInstant && input.challengeType === "REWARD" ? "REWARD" as const : "STANDARD" as const,
    competitionMode: isInstant ? "ADMIN_INSTANT_COMPETITION" as const : "STANDARD" as const,
    reviewMode: isInstant ? "ADMIN_ZERO_REVIEW" as const : "MODERATOR_REVIEW" as const,
    winnerPolicy: isInstant ? "FIRST_PERFECT_COMPLETION" as const : "LEADERBOARD" as const,
    ...(isInstant ? {
      instantCompetition: {
        closingTimeMs,
        zeroModeratorReviewAcknowledged: true as const,
        publishedAtMs: now,
        publishedBy: creator.uid,
        winner: null,
        endedWithoutWinnerAtMs: null,
        cancelledAtMs: null,
        cancelledBy: null,
        cancelReason: null,
      },
    } : {}),
    rewardChallenge: !isInstant && input.challengeType === "REWARD" ? { quizId: id, creatorId: creator.uid, amountMinor: input.rewardChallenge!.amountMinor, currency: input.rewardChallenge!.currency.toUpperCase(), winnerRule: "FIRST_PERFECT_SCORE" as const, status: input.submitImmediately ? "AWAITING_REVIEW" as const : "DRAFT" as const, fundingStatus: "PENDING" as const, acceptedSubmissionCount: 0, scoredSubmissionCount: 0, endsAtMs: input.rewardChallenge!.endsAtMs } : null,
    title: input.title.trim(), description: input.description.trim(),
    categoryId: input.categoryId, categoryName: input.categoryName.trim(),
    difficulty: input.difficulty, visibility: input.visibility,
    status: isInstant
      ? ("REGISTRATION_OPEN" as const)
      : input.submitImmediately ? ("SUBMITTED_FOR_REVIEW" as const) : ("DRAFT" as const),
    creatorId: creator.uid, creatorName: creator.displayName,
    reviewerId: isInstant ? "" : input.reviewerId,
    reviewerName: isInstant ? "Zero Moderator Review (Admin Instant Publish)" : input.reviewerName,
    startTimeMs: input.startTimeMs, registrationDeadlineMs: deadline,
    durationSeconds, endTimeMs,
    questionTimerSeconds: input.questionTimerSeconds, entryFeeMinor: isInstant ? 0 : input.entryFeeMinor,
    currency: input.currency.toUpperCase(), questionCount: questions.length,
    registeredCount: 0, prizeSplit: input.prizeSplit, scoringConfig: input.scoringConfig,
    tags: input.tags.map((tag) => tag.trim()), sponsors: (input.sponsors ?? []).map((sponsor) => ({ name: sponsor.name.trim(), ...(sponsor.websiteUrl ? { websiteUrl: sponsor.websiteUrl.trim() } : {}) })), learningCourseIds: [...(input.learningCourseIds ?? [])], learningLessonIds: [...(input.learningLessonIds ?? [])], learningTopicIds: [...(input.learningTopicIds ?? [])],
    reviewerApproved: isInstant,
    questionFlags: [], createdAtMs: now, updatedAtMs: now,
  };
  const inviteCode = input.visibility === "PRIVATE" ? randomBytes(9).toString("base64url").slice(0, 12).toUpperCase() : undefined;
  return { quiz, questions, inviteCode };
}

export function canSubmitQuiz(status: QuizStatus, creatorId: string, actorId: string): boolean {
  return creatorId === actorId && ["DRAFT", "CHANGES_REQUESTED"].includes(status);
}
export function canReviewQuiz(status: QuizStatus, reviewerId: string, actorId: string): boolean {
  return reviewerId === actorId && ["SUBMITTED_FOR_REVIEW", "REVIEW_IN_PROGRESS"].includes(status);
}

export interface QuizPublicationTransition {
  status: QuizStatus;
  rewardStatus?: "DRAFT" | "AWAITING_FUNDING" | "LIVE";
}

/** Resolve the one-reviewer publication transition, preserving the Reward Challenge funding gate. */
export function resolveQuizReviewTransition(input: {
  decision: ReviewDecision;
  challengeType?: string;
  fundingStatus?: string;
  startTimeMs: unknown;
  registrationDeadlineMs?: unknown;
  nowMs: number;
}): Validation<QuizPublicationTransition> {
  if (input.decision === "CHANGES_REQUESTED") {
    return {
      ok: true,
      value: {
        status: "CHANGES_REQUESTED",
        ...(input.challengeType === "REWARD" ? { rewardStatus: "DRAFT" as const } : {}),
      },
    };
  }
  const startTimeMs = typeof input.startTimeMs === "number" ? input.startTimeMs : Number(input.startTimeMs);
  if (!Number.isFinite(startTimeMs) || startTimeMs <= input.nowMs) {
    return { ok: false, message: "The competition start time has passed; it cannot be opened for registration." };
  }
  const registrationDeadlineMs = computeEnforcedRegistrationDeadline(startTimeMs, input.registrationDeadlineMs);
  const reward = input.challengeType === "REWARD";
  const fundingVerified = reward && input.fundingStatus === "VERIFIED";
  return {
    ok: true,
    value: {
      status: reward && !fundingVerified
        ? "APPROVED"
        : registrationDeadlineMs <= input.nowMs ? "REGISTRATION_CLOSED" : "REGISTRATION_OPEN",
      ...(reward ? { rewardStatus: fundingVerified ? "LIVE" as const : "AWAITING_FUNDING" as const } : {}),
    },
  };
}

/** Verified reward funding opens registration only while the schedule still permits it. */
export function resolveVerifiedRewardFundingTransition(input: {
  startTimeMs: unknown;
  registrationDeadlineMs?: unknown;
  nowMs: number;
}): QuizPublicationTransition {
  const startTimeMs = typeof input.startTimeMs === "number" ? input.startTimeMs : Number(input.startTimeMs);
  const registrationDeadlineMs = computeEnforcedRegistrationDeadline(startTimeMs, input.registrationDeadlineMs);
  return {
    status: Number.isFinite(startTimeMs) && startTimeMs > input.nowMs && registrationDeadlineMs > input.nowMs
      ? "REGISTRATION_OPEN"
      : "REGISTRATION_CLOSED",
    rewardStatus: "LIVE",
  };
}
