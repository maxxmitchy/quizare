import type {
  FairPlayAppealCorrectionProcedure,
  FairPlayAppealOutcome,
  FairPlayDisqualificationAppealRecord,
} from "../domain/fairplay-appeals.js";

export type UserNotificationDeliveryStatus = "PENDING" | "DELIVERED" | "FAILED";

export type UserNotificationRecord = {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  deliveryStatus: UserNotificationDeliveryStatus;
  deliveryAttempts: number;
  lastErrorCode: string | null;
  createdAtMs: number;
  deliveredAtMs: number | null;
  readAtMs: number | null;
};

export type SubmitFairPlayAppealCommand = {
  attemptId: string;
  quizId: string;
  quizTitle?: string;
  userId: string;
  participantName?: string;
  reason: string;
  evidenceReferences: string[];
  disqualificationReason: string;
  disqualifiedAtMs: number;
  originalDecisionBy: string;
  quizCreatorId: string | null;
  quizReviewerId: string | null;
  nowMs: number;
};

export type DecideFairPlayAppealCommand = {
  appealId: string;
  actorUid: string;
  actorName?: string;
  actorIsPlatformModerator?: boolean;
  outcome: FairPlayAppealOutcome;
  note: string;
  nowMs: number;
};

export type DecideFairPlayAppealResult = {
  appeal: FairPlayDisqualificationAppealRecord;
  correctionProcedure: FairPlayAppealCorrectionProcedure;
  notification: UserNotificationRecord;
};

export interface FairPlayAppealRepository {
  submitAppeal(command: SubmitFairPlayAppealCommand): Promise<{
    appeal: FairPlayDisqualificationAppealRecord;
    notification: UserNotificationRecord;
  }>;
  decideAppeal(command: DecideFairPlayAppealCommand): Promise<DecideFairPlayAppealResult>;
  listByUser(userId: string, limit?: number): Promise<FairPlayDisqualificationAppealRecord[]>;
  listQueue(options?: { status?: string; limit?: number }): Promise<FairPlayDisqualificationAppealRecord[]>;
  recordNotificationDeliveryResult(input: {
    notificationId: string;
    deliveryStatus: UserNotificationDeliveryStatus;
    errorCode?: string | null;
    nowMs: number;
  }): Promise<void>;
}
