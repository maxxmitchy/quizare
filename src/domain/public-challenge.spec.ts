import { describe, expect, it } from 'vitest';
import { hasIndependentReviewerApproval, isPubliclyJoinableChallenge } from './public-challenge';

describe('public challenge presentation', () => {
  it('recognizes reviewer approval when the legacy moderator marker is absent', () => {
    const quiz = { status: 'REGISTRATION_OPEN' as const, reviewerApproved: true };
    expect(hasIndependentReviewerApproval(quiz)).toBe(true);
    expect(isPubliclyJoinableChallenge(quiz)).toBe(true);
  });

  it('recognizes reviewer approval when the legacy moderator marker is false', () => {
    const quiz = { status: 'REGISTRATION_OPEN' as const, reviewerApproved: true, moderatorApproved: false };
    expect(isPubliclyJoinableChallenge(quiz)).toBe(true);
  });

  it('does not present an unapproved or non-registration challenge as joinable', () => {
    expect(isPubliclyJoinableChallenge({ status: 'REGISTRATION_OPEN', reviewerApproved: false })).toBe(false);
    expect(isPubliclyJoinableChallenge({ status: 'REVIEW_IN_PROGRESS', reviewerApproved: true })).toBe(false);
  });
});
