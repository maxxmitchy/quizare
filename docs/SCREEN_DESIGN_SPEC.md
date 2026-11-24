# QUIZARE — Product Screen Design Specification

**Companion:** GAME_EXPERIENCE_BLUEPRINT.md  
**Direction:** Professional quiz and assessment platform with a strong gaming experience: engaging challenges, timed play, progression, achievements, rankings and satisfying feedback, all grounded in fair competition.  
**Scope:** Transform the complete experience while preserving existing capabilities and backend contracts unless a separately approved product change is required.

## 1. Discover — the discovery hub

Discover is the first screen, not a conventional marketing homepage.

**Hierarchy**
1. Compact main navigation: brand, Discover, My Dashboard, Rankings; auth-aware Create; role-aware Governance; participant/account control.
2. One concise assessment-period banner, only when current assessment period data exists.
3. One discipline selector.
4. One compact search and advanced-filter control.
5. Compact lifecycle selector for supported states.
6. Quiz or Competition cards grouped only when grouping improves orientation (for example Live, Registration Open, Upcoming, Recently Completed).

**Quiz or Competition cards**
- Discipline, status, title, concise description.
- Start time or registration deadline, as appropriate.
- Authoritative participant count only if available.
- Eligibility and action: View Details, Register, Enter Quiz, View Results.
- Use artwork and a strong visual state to make quizzes and competitions feel engaging and easy to understand.

Do not show duplicate subject controls, repeated category rows, long page explanations, invented countdowns or fake participant totals. The Discover screen is a challenge lobby: compact title, featured live/open challenge, discipline chips, search/filter and scannable challenge cards. No marketing-style hero, long introduction, community feed or promotional sections competing with the challenges.

**Discover states:** first visit, returning participant, no competitions, no results for filters, loading, network error, assessment period transition, signed-out visitor and suspended account where relevant.

## 2. Quiz Details — before participation

Treat each quiz or competition as an quiz overview.

Show:
- Quiz or Competition title, discipline, host and lifecycle state.
- Start time, registration deadline, question count, timer and rules.
- Entry/fee information only as supported by current beta behavior.
- Visibility and invitation requirements.
- Eligibility and registration state.
- Participant roster/count only when authorized and authoritative.
- One prominent action with correct lifecycle state.
- Quiz countdown only when derived from a real server-backed schedule.

The lobby must not expose answer keys, private invite secrets or restricted participant data.

## 3. Live Quiz — participation

This is the actual quiz screen. Preserve existing server-authoritative timer, answer lock, randomized question order/options, reconnect handling and FairPlay telemetry.

Visual hierarchy:
1. Quiz identity and current question progress.
2. Dominant countdown/timer.
3. Question text/media.
4. Large, accessible answer choices.
5. Submission/locked/expired feedback.
6. Minimal connection and integrity status.

Do not show global navigation, unrelated discussions, Points popups, leaderboard shifts or distracting animations during a live quiz. Transitions must not interfere with server timer semantics. Respect reduced-motion settings.

## 4. Quiz Results — post-game

Show:
- Completion and result finality state (pending, under review, finalized where supported).
- Quiz or Competition identity.
- Verified score, accuracy, placement and tie-break explanation as appropriate.
- Personal performance summary.
- Question review/explanations only when allowed by competition lifecycle and access policy.
- Progression awards only after backend evaluation has completed.
- Clear next action: standings, profile or return to Discover.

Never imply that a pending score is an official final placement.

## 5. Rankings — competition and assessment period

Provide distinct, clearly labeled scopes:
- Quiz or Competition leaderboard: one competition's verified standings.
- Assessment period leaderboard: aggregation across eligible assessment period competitions using an approved formula.
- All-time participant record: only if a meaningful authoritative metric is defined.

Show scope, date/assessment period, final/provisional state, rank, participant identity and the relevant competitive metric. Highlight the current participant. A top-three podium is useful where it fits, but the rest of the table must remain easy to scan on mobile.

Points and level must never be displayed as quiz or competition score. Assessment period ranking must not silently use Points unless explicitly approved as the assessment period formula.

## 6. My Dashboard

A signed-in participant dashboard (`My Dashboard`):
- Next action / next registered competition.
- Current assessment period and assessment period standing, when available.
- Participant level and Points progress, when implemented.
- Recent verified results.
- Registered/upcoming competitions.
- Milestone highlights.
- Recent activity and history.
- Fast entry to profile and rankings.

The dashboard is a game hub, not an account report. Prioritize the next challenge, a compact level/Points strip when enabled, upcoming challenges and recent finishes. Move payment ledger, audit activity and secondary account details out of the primary participant home. Empty states should guide a new participant to Discover.

## 7. Profile

A private, authenticated participant identity page containing:
- Display name, avatar treatment and member identity.
- Progress level and lifetime Points, when backed by the progression system.
- Current assessment period summary.
- Milestones with earned dates and criteria.
- Quiz or Competition history and verified placements.
- Discipline participation/record where supported.
- Public/private profile settings only if the product supports them. The current Profile route is private to its owner; public profile discovery is not implemented.

Do not expose email, private account information, private competition participation or moderation records on a public profile.

## 8. Assessment period Experience

A assessment period page or focused section shows:
- Assessment period name, start/end dates and current state.
- How assessment period standings are calculated.
- Eligible quizzes and competitions.
- Current participant standing and movement, if historical snapshots exist.
- Past assessment period archive and final standings.
- Transition from active to finalized/archive state.

Do not invent assessment periodal rewards or reset lifetime progression at assessment period end.

## 9. Creator Studio

Retain existing wizard fields, validation and workflow. Present it as quiz or competition setup:
1. Basics and discipline.
2. Competition format and schedule.
3. Questions and scoring.
4. Entry/reward configuration according to enabled beta rules.
5. People: independent reviewer and moderator.
6. Preview and submit.

One focused step at a time; clear progress; compact fields; inline validation; save draft and pipeline. Preserve the current underlying lifecycle and review gates. Do not expose create wizard to anonymous users or unverified accounts where verification is required.

## 10. Governance

Reviewer: assigned review queue, question/source inspection, flags/notes, approve/request changes and conflict status.

Moderator: authorized moderation queue, quiz or competition configuration checks, category decisions, FairPlay cases/appeals and audit trail.

Administrator: role assignment/revocation, account suspension/reinstatement, category decisions, reports and backend-sourced audit history.

Each workspace should feel like an operations station within the same game product, not a generic admin template. Preserve least privilege and independent roles.

## 11. Community

Keep existing discussions and moderation functions. Community should support the competition ecosystem, not distract from the core match loop. Browse access and authenticated participation follow existing policy.

## 12. Shared UX requirements

- One clear primary action per screen. Keep default participant screens concise: one heading, minimal supporting copy and only essential facts; use collapsed disclosures for secondary rules and operational detail.
- Compact copy, no redundant headings/filters.
- Responsive desktop/tablet/mobile layouts.
- Keyboard accessibility, clear focus, sufficient contrast and touch targets.
- Reduced-motion support.
- Designed loading, empty, error, pending, unauthorized and suspended states.
- No dead controls or fake game data.
