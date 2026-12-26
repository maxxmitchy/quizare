export type ChallengeType = 'STANDARD' | 'REWARD';

export type RewardChallengeStatus =
  | 'DRAFT'
  | 'AWAITING_REVIEW'
  | 'AWAITING_FUNDING'
  | 'LIVE'
  | 'WINNER_PENDING_VERIFICATION'
  | 'AWARDED'
  | 'PAID'
  | 'EXPIRED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'CANCELLED';

export type RewardFundingStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'VERIFIED'
  | 'FAILED'
  | 'RECONCILIATION_REQUIRED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export type RewardClaimStatus =
  | 'OPEN'
  | 'RESERVED'
  | 'AWAITING_REVIEW'
  | 'CONFIRMED'
  | 'DISQUALIFIED'
  | 'SETTLED';

export interface RewardChallengeSummary {
  quizId: string;
  creatorId: string;
  amountMinor: number;
  currency: string;
  winnerRule: 'FIRST_PERFECT_SCORE';
  status: RewardChallengeStatus;
  fundingStatus: RewardFundingStatus;
  endsAtMs: number;
  provisionalWinnerUserId?: string | null;
  confirmedWinnerUserId?: string | null;
}

export type UserRole = 'PARTICIPANT' | 'CREATOR' | 'REVIEWER' | 'MODERATOR' | 'ADMIN';

export type DifficultyLevel = 'FOUNDATIONAL' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT';

export type QuizVisibility = 'PUBLIC' | 'PRIVATE';

export type QuizStatus =
  | 'DRAFT'
  | 'SUBMITTED_FOR_REVIEW'
  | 'REVIEW_IN_PROGRESS'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'REGISTRATION_OPEN'
  | 'REGISTRATION_CLOSED'
  | 'LIVE'
  | 'COMPLETED'
  | 'RESULTS_FINALIZED'
  | 'SUSPENDED'
  | 'CANCELLED';

export type CompetitionMode = 'STANDARD' | 'ADMIN_INSTANT_COMPETITION';
export type ReviewMode = 'MODERATOR_REVIEW' | 'ADMIN_ZERO_REVIEW';
export type WinnerPolicy = 'LEADERBOARD' | 'FIRST_PERFECT_COMPLETION';

export interface InstantCompetitionWinner {
  attemptId: string;
  userName: string;
  handle: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  acceptedAtMs: number;
  confirmedAtMs: number;
  qualificationReason: 'FIRST_PERFECT_COMPLETION';
}

export interface InstantCompetitionConfig {
  closingTimeMs: number;
  zeroModeratorReviewAcknowledged: boolean;
  publishedAtMs: number;
  publishedBy: string;
  endedWithoutWinnerAtMs?: number | null;
  cancelledAtMs?: number | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  winner?: InstantCompetitionWinner | null;
}

export type PaymentProvider = 'SANDBOX' | 'PAYSTACK' | 'FLUTTERWAVE';

export type TransactionStatus =
  | 'INITIATED'
  | 'PENDING_VERIFICATION'
  | 'SANDBOX_VERIFIED'
  | 'VERIFIED'
  | 'FAILED'
  | 'REFUNDED';

export type RegistrationPaymentStatus =
  | 'FREE_CONFIRMED'
  | 'PENDING_PAYMENT'
  | 'SANDBOX_PAID'
  | 'VERIFIED_PAID'
  | 'REFUNDED';

export type TieBreakerRule = 'FASTEST_TOTAL_TIME' | 'EARLIEST_SUBMISSION' | 'MODERATOR_REVIEW';

export interface UserProfile {
  uid: string;
  displayName: string;
  handle: string;
  email: string;
  phoneNumber?: string;
  bio: string;
  roles: UserRole[];
  quizzesPlayed: number;
  quizzesWon: number;
  totalEarningsMinor: number;
  emailVerified: boolean;
  suspended?: boolean;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  subcategories: string[];
  tags: string[];
  isOfficial: boolean;
  moderationStatus: 'APPROVED' | 'PENDING_MODERATION' | 'REJECTED';
  createdBy: string;
}

export interface PrizeSplit {
  firstPercent: number;
  secondPercent: number;
  thirdPercent: number;
}

export interface ScoringConfig {
  pointsPerCorrect: number;
  negativeMarking: number;
  tieBreakerRule: TieBreakerRule;
}

export interface QuizQuestionPublic {
  id: string;
  quizId: string;
  prompt: string;
  options: string[];
  difficulty: DifficultyLevel;
  timerSeconds?: number;
  orderIndex: number;
  categoryTag: string;
  imageUrl?: string;
  sourceBankId?: string;
  sourceMasterQuestionId?: string;
  sourceMasterQuestionVersion?: number;
  includeInPool: boolean;
}

export interface QuizAnswerKey {
  questionId: string;
  quizId: string;
  correctOptionIndex: number;
  explanation: string;
  sourceReference: string;
}

export interface QuestionFlag {
  questionId: string;
  flaggedBy: string;
  reason: string;
  suggestedEdit?: string;
  resolved: boolean;
}

export type QuizCreationInput = Omit<Quiz, 'id' | 'registeredCount' | 'reviewerApproved' | 'moderatorApproved' | 'moderatorId' | 'moderatorName' | 'moderationNote' | 'questionFlags' | 'createdAtMs' | 'updatedAtMs' | 'rewardChallenge' | 'instantCompetition'> & {
  rewardChallenge?: Pick<RewardChallengeSummary, 'amountMinor' | 'currency' | 'winnerRule' | 'endsAtMs'> | null;
  closingTimeMs?: number;
  zeroModeratorReviewAcknowledged?: boolean;
};

export interface QuizSponsor {
  id: string;
  name: string;
  websiteUrl: string;
  logoUrl: string;
  logoAssetId: string;
  logoStoragePath: string;
  logoProvider: 'R2';
}

export interface Quiz {
  id: string;
  /** Missing on legacy documents; consumers must interpret it as STANDARD. */
  challengeType?: ChallengeType;
  competitionMode?: CompetitionMode;
  reviewMode?: ReviewMode;
  winnerPolicy?: WinnerPolicy;
  instantCompetition?: InstantCompetitionConfig | null;
  rewardChallenge?: RewardChallengeSummary | null;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  difficulty: DifficultyLevel;
  visibility: QuizVisibility;
  inviteCode?: string;
  status: QuizStatus;
  coverImage?: string;
  creatorId: string;
  creatorName: string;
  reviewerId: string;
  reviewerName: string;
  /** Legacy assignment retained only when reading older competition documents. */
  moderatorId?: string;
  moderatorName?: string;
  startTimeMs: number;
  registrationDeadlineMs: number;
  /** Fixed total attempt window calculated from the scheduled start and question timers. */
  durationSeconds?: number;
  endTimeMs?: number;
  questionTimerSeconds: number;
  entryFeeMinor: number;
  currency: string;
  questionCount: number;
  questionSetRevision?: number;
  registeredCount: number;
  prizeSplit: PrizeSplit;
  scoringConfig: ScoringConfig;
  tags: string[];
  /** Optional challenge-specific sponsor acknowledgements, shown on the public details page. */
  sponsors?: QuizSponsor[];
  /** Published Learn lesson IDs explicitly linked by the quiz creator. */
  /** Published course IDs explicitly linked by the quiz creator. */
  learningCourseIds?: string[];
  learningLessonIds?: string[];
  /** Active topic taxonomy IDs explicitly linked to this challenge. */
  learningTopicIds?: string[];
  reviewerApproved: boolean;
  /** Legacy second-stage approval marker; new competitions do not use it. */
  moderatorApproved?: boolean;
  reviewNote?: string;
  moderationNote?: string;
  questionFlags: QuestionFlag[];
  createdAtMs: number;
  updatedAtMs: number;
  featuredOnHome?: boolean;
}

export type RegisteredQuizSummary = Pick<Quiz,
  | "id" | "title" | "description" | "categoryId" | "categoryName" | "difficulty"
  | "visibility" | "status" | "creatorId" | "creatorName" | "reviewerId" | "reviewerName"
  | "startTimeMs" | "registrationDeadlineMs" | "questionTimerSeconds" | "entryFeeMinor"
  | "currency" | "questionCount" | "registeredCount" | "createdAtMs" | "updatedAtMs"
  | "learningCourseIds" | "learningLessonIds" | "learningTopicIds"
> & Pick<Quiz, "coverImage" | "challengeType" | "competitionMode" | "reviewMode" | "winnerPolicy" | "instantCompetition" | "durationSeconds" | "endTimeMs" | "moderatorId" | "moderatorName">;

export interface QuizRegistration {
  id: string;
  quizId: string;
  userId: string;
  userName: string;
  paymentStatus: RegistrationPaymentStatus;
  transactionId?: string;
  registeredAtMs: number;
  /** Safe quiz metadata for dashboard display; absent if the quiz was deleted. */
  quiz?: RegisteredQuizSummary;
}

export interface PaymentTransaction {
  id: string;
  quizId: string;
  userId: string;
  provider: PaymentProvider;
  idempotencyKey: string;
  entryFeeMinor: number;
  processingFeeMinor: number;
  platformFeeMinor: number;
  totalChargedMinor: number;
  netPrizeContributionMinor: number;
  currency: string;
  status: TransactionStatus;
  reference: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ParticipantAnswerRecord {
  questionId: string;
  selectedOptionIndex: number; // -1 when unanswered/missed
  responseMs: number;
  submittedAtMs: number;
  timedOut: boolean;
}

export interface FairPlayAttemptTelemetry {
  attemptId: string;
  quizId: string;
  userId: string;
  userName: string;
  focusLossEvents: { timestampMs: number; durationMs?: number }[];
  duplicateSessionDetected: boolean;
  answers: ParticipantAnswerRecord[];
  startedAtMs: number;
  completedAtMs?: number;
}

export interface FairPlayReviewCase {
  attemptId: string;
  quizId: string;
  userId: string;
  userName: string;
  riskScore: number; // 0-100 advisory signal for moderator only
  signals: string[];
  status: 'CLEAR' | 'FLAGGED_FOR_REVIEW' | 'CLEARED_BY_MODERATOR' | 'DISQUALIFIED_BY_MODERATOR' | 'APPEAL_SUBMITTED';
  moderatorDecisionNote?: string;
  appealNote?: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string;
  handle: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  totalResponseMs: number;
  completedAtMs: number;
  completionStatus: 'VERIFIED' | 'UNDER_REVIEW' | 'NEEDS_TIE_BREAK';
  prizeAllocationMinor: number;
}

export interface PrizeAllocation {
  id: string;
  quizId: string;
  userId: string;
  userName: string;
  rank: 1 | 2 | 3;
  amountMinor: number;
  currency: string;
  status: 'ALLOCATED' | 'DISPUTED' | 'APPROVED_FOR_PAYOUT' | 'PAID';
}

export interface AchievementRecord {
  id: string;
  userId: string;
  code: string;
  title: string;
  description: string;
  awardedAtMs: number;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetId: string;
  summary: string;
  createdAtMs: number;
}
