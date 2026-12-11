# Competition Publishing Workflow

## Product rule

Routine competition publishing has exactly two accountable actors:

1. **Creator** — prepares the competition, assigns one independent reviewer, and submits or resubmits the question set.
2. **Independent reviewer** — checks question accuracy, answer keys, source quality, clarity and fairness. Approval opens registration without a second competition-level approval.

A creator cannot review their own competition. The backend verifies the creator, reviewer profile, account state, email verification, assigned reviewer identity, and review state. The reviewer decision is recorded in the review record and audit log.

## Standard competition lifecycle

- `DRAFT` → creator submits → `SUBMITTED_FOR_REVIEW`.
- Reviewer requests changes → `CHANGES_REQUESTED`; the creator edits and resubmits.
- Reviewer approves → `REGISTRATION_OPEN`, or `REGISTRATION_CLOSED` if the registration cutoff has already passed.
- Approval is rejected if the scheduled start time has already passed.
- The existing enforced 24-hour registration cutoff remains authoritative.

There is no `moderatorId` assignment or per-competition moderator approval in newly created competition documents.

## Reward Challenge funding gate

Reward Challenges retain a separate financial control; it is not a publishing role:

- Reviewer approval places an unfunded Reward Challenge in `APPROVED` with reward status `AWAITING_FUNDING`.
- Registration remains unavailable while funding is pending, failed, or under reconciliation.
- The trusted funding verification flow marks the reward as funded and opens registration only when the scheduled start and enforced registration deadline still permit it.
- If the scheduled start or registration deadline has passed by the time funding is verified, the competition is not reopened for registration.
- If an already funded Reward Challenge needs a revised question set, fresh reviewer approval can reopen registration without repeating funding.

Payment verification, refund controls, winner verification, and payout safeguards remain unchanged.

## Platform-level oversight remains

The platform-wide `MODERATOR` and `ADMIN` capabilities are not removed. They remain separate from routine publishing and may be used for:

- documented platform safety actions, including suspension and escalation;
- FairPlay evidence and participant appeals;
- reward winner verification and related integrity review;
- platform-wide governance, security and audit responsibilities.

The legacy competition moderation endpoint rejects `APPROVED` and `REJECTED` publishing decisions. Only a platform moderator or administrator can use its platform-level suspension or escalation actions. Platform oversight cannot act as a second publishing approver.

## Question-set revisions

When an eligible creator changes a question set before the 24-hour cutoff and before an official attempt exists:

- the previous reviewer approval is cleared;
- the revised set returns to `SUBMITTED_FOR_REVIEW`;
- the assigned reviewer receives the review notification;
- registered participants retain their registrations and are notified that the revised questions are being reviewed;
- reviewer approval reopens registration directly, subject to the same time and Reward Challenge funding gates.

No separate moderation queue, assignment, notification, or approval is generated for a question-set revision.

## Backward compatibility

Older Firestore documents may still contain `moderatorId`, `moderatorName`, `moderatorApproved`, and `moderationNote`. These fields are optional legacy metadata for reading older records. This workflow does not require them, create them on new competitions, or run a destructive migration to delete them. Legacy private-workspace access remains compatible where an older document still has an assigned moderator.

## Auditability and enforcement

Publishing decisions are enforced by the trusted backend, not by client-side status changes. The domain transition helpers `resolveQuizReviewTransition` and `resolveVerifiedRewardFundingTransition` centralize the standard/reward paths and are covered for reviewer approval, unfunded rewards, verified funding, elapsed registration cutoffs and past start times. Reviewer decisions, platform moderation actions, funding verification, and subsequent lifecycle changes remain auditable. The Firestore rules were not changed as part of this workflow update.
