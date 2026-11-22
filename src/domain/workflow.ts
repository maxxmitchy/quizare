import type { Quiz, QuizStatus } from '../types/domain';

const ALLOWED_TRANSITIONS: Record<QuizStatus, QuizStatus[]> = {
  DRAFT: ['SUBMITTED_FOR_REVIEW', 'SUSPENDED'],
  SUBMITTED_FOR_REVIEW: ['REVIEW_IN_PROGRESS', 'CHANGES_REQUESTED', 'SUSPENDED'],
  REVIEW_IN_PROGRESS: ['CHANGES_REQUESTED', 'APPROVED', 'SUSPENDED'],
  CHANGES_REQUESTED: ['SUBMITTED_FOR_REVIEW', 'DRAFT', 'SUSPENDED'],
  APPROVED: ['PUBLISHED', 'REGISTRATION_OPEN', 'SUSPENDED'],
  PUBLISHED: ['REGISTRATION_OPEN', 'SUSPENDED'],
  REGISTRATION_OPEN: ['REGISTRATION_CLOSED', 'LIVE', 'SUSPENDED'],
  REGISTRATION_CLOSED: ['LIVE', 'SUSPENDED'],
  LIVE: ['COMPLETED', 'SUSPENDED'],
  COMPLETED: ['RESULTS_FINALIZED', 'SUSPENDED'],
  RESULTS_FINALIZED: [],
  SUSPENDED: ['DRAFT', 'REGISTRATION_OPEN'],
};

export type ActorRoleForTransition = 'CREATOR' | 'REVIEWER' | 'MODERATOR' | 'ADMIN';

export interface TransitionCheckResult {
  allowed: boolean;
  reason?: string;
}

export function canTransitionQuizStatus(
  quiz: Pick<Quiz, 'status' | 'creatorId' | 'reviewerId' | 'moderatorId' | 'reviewerApproved' | 'moderatorApproved'>,
  actorId: string,
  actorRole: ActorRoleForTransition,
  targetStatus: QuizStatus
): TransitionCheckResult {
  if (!ALLOWED_TRANSITIONS[quiz.status].includes(targetStatus)) {
    return {
      allowed: false,
      reason: `Cannot transition quiz directly from ${quiz.status} to ${targetStatus}.`,
    };
  }

  if (actorRole === 'ADMIN') {
    return { allowed: true };
  }

  if (actorRole === 'CREATOR') {
    if (actorId !== quiz.creatorId) {
      return { allowed: false, reason: 'Only the quiz creator can perform creator transitions.' };
    }
    if (!['SUBMITTED_FOR_REVIEW', 'DRAFT'].includes(targetStatus)) {
      return {
        allowed: false,
        reason: 'Creators cannot bypass independent review or self-approve publication.',
      };
    }
    return { allowed: true };
  }

  if (actorRole === 'REVIEWER') {
    if (actorId !== quiz.reviewerId || actorId === quiz.creatorId) {
      return {
        allowed: false,
        reason: 'Only the appointed independent reviewer (not the creator) can review questions.',
      };
    }
    if (!['REVIEW_IN_PROGRESS', 'CHANGES_REQUESTED', 'APPROVED'].includes(targetStatus)) {
      return { allowed: false, reason: 'Reviewers can only manage question review statuses.' };
    }
    return { allowed: true };
  }

  if (actorRole === 'MODERATOR') {
    if (actorId !== quiz.moderatorId || actorId === quiz.creatorId) {
      return {
        allowed: false,
        reason: 'Only the appointed independent moderator (not the creator) can moderate publication.',
      };
    }
    if (['PUBLISHED', 'REGISTRATION_OPEN'].includes(targetStatus) && !quiz.reviewerApproved) {
      return {
        allowed: false,
        reason: 'Quiz cannot open registration until independent question review is approved.',
      };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: 'Unauthorized role.' };
}
