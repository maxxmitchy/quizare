# QUIZARE — Competitive Game Systems Specification

**Status:** Product rules specification; implementation must not begin until open balancing decisions are approved.  
**Companion:** GAME_EXPERIENCE_BLUEPRINT.md

This document defines how long-term game systems relate to the existing trusted competition engine.

## 1. System boundaries

Keep these records and metrics separate:
- Attempt answer data and match score.
- Final tournament placement.
- Season standings.
- XP ledger.
- Lifetime level.
- Achievement awards.
- Player profile and competition history.

No client-side code is authoritative for any of these records.

## 2. Seasons

A season is a configured competitive period with:
- Stable season ID and display name.
- Start/end timestamps and timezone/display policy.
- Lifecycle: scheduled, active, closing, finalized, archived.
- Eligible tournament rules.
- Approved season-points aggregation formula and tie-breaks.
- Finalization and correction policy.
- Optional season-specific achievements, only when defined.

Season standings must be derived from eligible finalized tournament results. The aggregation formula is still a product decision. Candidate models include placement points, normalized performance points or a hybrid; no model is selected here.

Required behavior:
- Exclude draft, cancelled, disqualified or otherwise ineligible tournaments unless explicit policy says otherwise.
- Define how result corrections and appeals update season standings.
- Prevent double-counting a tournament/result.
- Snapshot or reproducibly calculate final standings.
- Keep season records after archive.
- Never reset lifetime XP, level or permanent achievements when a season ends.

## 3. XP ledger

XP is a progression ledger, not a competitive scoring system.

Each award record should include:
- Stable award/event ID for idempotency.
- Player UID.
- Event type and source entity ID.
- XP delta.
- Rule/version identifier.
- Created timestamp and actor/source.
- Status or reversal reference where needed.

Rules:
- Award from trusted backend after verifying the source event.
- Idempotent processing prevents duplicate awards on retries.
- Define caps and anti-farming policy before launch.
- Support auditable reversals for invalidated results.
- Do not award for page views, navigation, repeated retries or unverified client claims.
- XP amount table is not approved; no numeric reward should be hardcoded until signed off.

Candidate XP events for balancing:
- First eligible completed match.
- Eligible completed tournament participation.
- Verified accuracy milestone.
- Participation milestone across distinct tournaments.
- Season participation milestone.

Do not reward raw speed unless explicitly approved and consistent with competition rules.

## 4. Levels

Level is derived from cumulative lifetime XP through a versioned threshold curve. The curve is not yet selected.

Requirements:
- Monotonic progression under normal awards.
- Stable calculation across clients.
- Explicit handling for XP reversals.
- No competitive advantage or access privilege from a level unless separately approved.
- UI shows current level and progress to next level only when thresholds are configured.
- Level titles and threshold table require product approval.

## 5. Achievements

Each achievement definition requires:
- Stable achievement ID.
- Name, description and icon/art reference.
- Trigger event and exact criteria.
- One-time/repeatable/seasonal classification.
- Evaluation version.
- Award timestamp and source event.
- Revocation/reversal policy if its source result is invalidated.

Candidate categories: first match, participation milestones, accuracy milestones, discipline breadth, comeback/improvement and seasonal participation. Final achievements and thresholds remain to be approved.

Achievements are recognition only. They do not alter match scoring or season points unless a separately approved rule explicitly says otherwise.

## 6. Player profile

Profile aggregates:
- Public display identity and avatar.
- Lifetime XP and level when enabled.
- Current season summary.
- Earned achievements.
- Verified competition history and placements.
- Supported discipline statistics.
- Profile visibility preferences only if designed and secured.

Never expose private contact details, private tournament data, internal moderation notes, FairPlay evidence or account governance state.

## 7. Leaderboards

Required scopes:
1. Tournament leaderboard — existing trusted finalized results.
2. Season leaderboard — approved aggregation over eligible finalized tournaments.
3. All-time leaderboard — optional and blocked until its metric and tie-breaks are defined.

Each leaderboard must show its scope and finality (live/provisional/final). Do not combine XP with match score. Use stable tie-break behavior from the relevant system.

## 8. Anti-abuse and integrity

- XP and achievements are awarded server-side only.
- Idempotency keys prevent duplicate event awards.
- Eligibility checks exclude invalid, abandoned or disqualified events according to approved policy.
- Result reversals reconcile season points and awards.
- No client can write its own XP, level, achievement or leaderboard rank.
- Audit award rule versions and corrections.
- Do not use intrusive surveillance or automatic punitive decisions.

## 9. Product decisions required before activation

1. Season duration/cadence and naming.
2. Season points formula and tie-breaks.
3. XP event values, caps and anti-farming rules.
4. Level threshold curve and titles.
5. Achievement catalog, thresholds and repeatability.
6. Whether streaks exist and exact qualifying-day rules.
7. Public profile visibility defaults and privacy controls.
8. Whether an all-time leaderboard is useful and what it measures.

Until approved, design the UI states but do not fabricate or persist placeholder game-system data.
