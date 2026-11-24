# QUIZARE — Competitive Game Screen Design Specification

**Companion:** GAME_EXPERIENCE_BLUEPRINT.md  
**Direction:** Competitive quiz game with seasons, levels, XP, achievements, player profiles, tournaments and leaderboards.  
**Scope:** Transform the complete experience while preserving existing capabilities and backend contracts unless a separately approved product change is required.

## 1. Arena — the game hub

The Arena is the first screen, not a conventional marketing homepage.

**Hierarchy**
1. Compact game header: brand, Arena, My Game, Rankings; auth-aware Create; role-aware Governance; player/account control.
2. One concise seasonal/event banner, only when current season data exists.
3. One discipline selector.
4. One compact search and advanced-filter control.
5. Compact lifecycle selector for supported states.
6. Tournament cards grouped only when grouping improves orientation (for example Live Now, Registration Open, Upcoming, Recently Completed).

**Tournament cards**
- Discipline, status, title, concise description.
- Start time or registration deadline, as appropriate.
- Authoritative participant count only if available.
- Eligibility and action: View Lobby, Register, Enter Match, View Results.
- Use artwork and a strong visual state to make tournaments feel like playable events.

Do not show duplicate subject controls, repeated category rows, long page explanations, invented countdowns or fake participant totals.

**Arena states:** first visit, returning player, no competitions, no results for filters, loading, network error, season transition, signed-out visitor and suspended account where relevant.

## 2. Tournament Lobby — pre-match

Treat each tournament as an event lobby.

Show:
- Tournament title, discipline, host and lifecycle state.
- Start time, registration deadline, question count, timer and rules.
- Entry/fee information only as supported by current beta behavior.
- Visibility and invitation requirements.
- Eligibility and registration state.
- Participant roster/count only when authorized and authoritative.
- One prominent action with correct lifecycle state.
- Match countdown only when derived from a real server-backed schedule.

The lobby must not expose answer keys, private invite secrets or restricted participant data.

## 3. Live Arena — gameplay

This is the actual match screen. Preserve existing server-authoritative timer, answer lock, randomized question order/options, reconnect handling and FairPlay telemetry.

Visual hierarchy:
1. Match identity and current question progress.
2. Dominant countdown/timer.
3. Question text/media.
4. Large, accessible answer choices.
5. Submission/locked/expired feedback.
6. Minimal connection and integrity status.

Do not show global navigation, unrelated discussions, XP popups, leaderboard shifts or distracting animations during a live match. Transitions must not interfere with server timer semantics. Respect reduced-motion settings.

## 4. Match Results — post-game

Show:
- Completion and result finality state (pending, under review, finalized where supported).
- Tournament identity.
- Verified score, accuracy, placement and tie-break explanation as appropriate.
- Personal performance summary.
- Question review/explanations only when allowed by competition lifecycle and access policy.
- Progression awards only after backend evaluation has completed.
- Clear next action: standings, profile or return to Arena.

Never imply that a pending score is an official final placement.

## 5. Rankings — competition and season

Provide distinct, clearly labeled scopes:
- Tournament leaderboard: one competition's verified standings.
- Season leaderboard: aggregation across eligible season competitions using an approved formula.
- All-time player record: only if a meaningful authoritative metric is defined.

Show scope, date/season, final/provisional state, rank, player identity and the relevant competitive metric. Highlight the current player. A top-three podium is useful where it fits, but the rest of the table must remain easy to scan on mobile.

XP and level must never be displayed as tournament score. Season ranking must not silently use XP unless explicitly approved as the season formula.

## 6. My Game — Player Hub

A signed-in player's game home (`My Game`):
- Next action / next registered competition.
- Current season and season standing, when available.
- Player level and XP progress, when implemented.
- Recent verified results.
- Registered/upcoming competitions.
- Achievement highlights.
- Recent activity and history.
- Fast entry to profile and rankings.

Prioritize the next action, not a large analytics dashboard. Empty states should guide a new player to the Arena.

## 7. Player Profile

A private, authenticated player identity page containing:
- Display name, avatar treatment and member identity.
- Level and lifetime XP, when backed by the progression system.
- Current season summary.
- Achievements with earned dates and criteria.
- Tournament history and verified placements.
- Discipline participation/record where supported.
- Public/private profile settings only if the product supports them. The current Player Profile route is private to its owner; public profile discovery is not implemented.

Do not expose email, private account information, private competition participation or moderation records on a public profile.

## 8. Season Experience

A season page or focused section shows:
- Season name, start/end dates and current state.
- How season standings are calculated.
- Eligible tournaments.
- Current player standing and movement, if historical snapshots exist.
- Past season archive and final standings.
- Transition from active to finalized/archive state.

Do not invent seasonal rewards or reset lifetime progression at season end.

## 9. Creator Studio

Retain existing wizard fields, validation and workflow. Present it as tournament setup:
1. Basics and discipline.
2. Competition format and schedule.
3. Questions and scoring.
4. Entry/reward configuration according to enabled beta rules.
5. People: independent reviewer and moderator.
6. Preview and submit.

One focused step at a time; clear progress; compact fields; inline validation; save draft and pipeline. Preserve the current underlying lifecycle and review gates. Do not expose create wizard to anonymous users or unverified accounts where verification is required.

## 10. Governance

Reviewer: assigned review queue, question/source inspection, flags/notes, approve/request changes and conflict status.

Moderator: authorized moderation queue, tournament configuration checks, category decisions, FairPlay cases/appeals and audit trail.

Administrator: role assignment/revocation, account suspension/reinstatement, category decisions, reports and backend-sourced audit history.

Each workspace should feel like an operations station within the same game product, not a generic admin template. Preserve least privilege and independent roles.

## 11. Community

Keep existing discussions and moderation functions. Community should support the competition ecosystem, not distract from the core match loop. Browse access and authenticated participation follow existing policy.

## 12. Shared UX requirements

- One clear primary action per screen.
- Compact copy, no redundant headings/filters.
- Responsive desktop/tablet/mobile layouts.
- Keyboard accessibility, clear focus, sufficient contrast and touch targets.
- Reduced-motion support.
- Designed loading, empty, error, pending, unauthorized and suspended states.
- No dead controls or fake game data.
