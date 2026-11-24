# QUIZARE — Screen-by-Screen Design Specification

Companion: GAME_EXPERIENCE_BLUEPRINT.md
Scope: UI/UX transformation only. Existing business functionality and backend contracts remain intact.

## 1. Arena — public landing and discovery

Purpose: Visitors discover a competition and understand the next action immediately.

Structure:
1. Compact header: QUIZARE mark, Arena, My Activity, Create (auth-aware), Governance (role-aware), Account.
2. One concise arena hero. Show season/event summary only when backed by real data.
3. One discipline selector. Selection filters the challenge list. No duplicate subject selector.
4. Compact toolbar: search plus one advanced-filter entry point.
5. Lifecycle chips: All, Open, Closing Soon, Completed, only where supported.
6. Tournament cards.

Cards show authoritative discipline and status, title, concise description, relevant schedule/deadline, trusted participant count and lifecycle-appropriate action. Do not invent counts, countdowns, awards or prize values.

Remove repeated subject selectors, long explanatory prose, permanent rows for every facet and controls that do nothing.

States: loading, empty, no filter matches, API failure/retry, and private competitions hidden from unauthorized visitors.

## 2. Tournament Lobby — existing quiz details

Purpose: Present the competition as a pre-match lobby.

Retain all existing details and registration behavior. Organize competition identity, host, status, start time, registration deadline, question count, timer, fee/payment state, rules, eligibility, public registration or private invitation, participant readiness and one prominent action. Respect payment-disabled beta behavior. Never expose answer keys, private invite codes or unapproved metadata to unauthorized users.

## 3. Live Arena — timed competition

Purpose: Keep attention on the current question and timer.

Retain distraction-free behavior and hide global navigation. Use one dominant timer/progress indicator, one question at a time, readable answer targets, clear submitted/locked/missed states and connection status. No XP popups, leaderboard movement or unrelated notifications during an attempt. Preserve 5–10 second timer rules, seeded randomization, answer lock and FairPlay behavior.

## 4. Results — post-match completion

Show completion state, competition title, verified score, accuracy, rank and tie-break details. Distinguish personal performance from official finalized standings. Reveal explanations only when lifecycle and access rules permit. Show progression only when authoritative data exists. Offer a clear next action. Never present provisional results as final.

## 5. Player Hub — current dashboard/profile

One compact home for signed-in players: identity/account status, next action, registered/upcoming competitions, recent verified results, history, persisted achievements and profile editing. Include a clear account control with Sign out. Prioritize next action and recent activity over long analytics.

## 6. Rankings

Use only supported scopes. Show top-three podium and compact list, highlight the signed-in player, display verified score and relevant tie-break fields, and distinguish live/provisional from finalized standings. Lifetime XP is never a tournament score.

## 7. Creator Workspace

Preserve the current wizard and all fields:
1. Basics.
2. Competition.
3. Questions.
4. Rewards.
5. People.
6. Publish.

Use one focused step at a time, clear progress/completion, compact grouped fields, inline validation, and a distinct draft/pipeline view. Preserve custom-category proposals and reviewer/moderator assignment. Gate entry according to route policy. Backend remains authoritative for email verification, assignee eligibility, conflicts, category approval and lifecycle.

## 8. Governance workspaces

Reviewer: assigned queue, question/source inspection, flags/notes, approve/request changes, conflict state.

Moderator: authorized moderation queue, configuration checks, category decisions, FairPlay cases/appeals and audit trail.

Administrator: role assignment/revocation, suspension/reinstatement, category decisions, reports, permitted financial records and backend-sourced audit history.

Keep reviewer, moderator and administrator capabilities separate. Preserve existing actions and data.

## 9. Discussions

Keep discussion spaces connected to a discipline or competition. Preserve public browsing where currently supported. Require authentication for posting, replying, following and reporting as currently enforced. Do not repeat the Arena discipline selector in the same shell.

## 10. Shared interaction standards

One clear primary action per screen; quiet secondary actions; consistent status language; responsive cards (3 wide, 2 medium, 1 mobile); touch targets around 44px; keyboard focus, labels and reduced-motion support. Design loading, empty, error and unauthorized states. No dead buttons, fake data or visual-only controls.
