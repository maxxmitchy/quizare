import type { Quiz } from '../types/domain';

/**
 * New competition publication is approved by one independent reviewer.
 * moderatorApproved is legacy compatibility metadata and is not a publication gate.
 */
export function hasIndependentReviewerApproval(quiz: Pick<Quiz, 'reviewerApproved'>): boolean {
  return quiz.reviewerApproved === true;
}

export function isPubliclyJoinableChallenge(
  quiz: Pick<Quiz, 'status' | 'reviewerApproved'>,
): boolean {
  return quiz.status === 'REGISTRATION_OPEN' && hasIndependentReviewerApproval(quiz);
}
