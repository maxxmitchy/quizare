# QUIZARE — Progress and Recognition Systems Specification

**Status:** Backend progression foundation implemented; activation remains blocked until product rules are approved. Progression is a core engagement system in QUIZARE's competitive game experience.  
**Companion:** GAME_EXPERIENCE_BLUEPRINT.md

This document defines how participation progress and recognition relate to the existing trusted quiz and competition services.

## 1. System boundaries

Keep these records and metrics separate:
- Attempt answer data and quiz score.
- Final quiz or competition placement.
- Assessment period standings.
- Points ledger.
- Lifetime level.
- Milestone awards.
- Participant profile and competition history.

No client-side code is authoritative for any of these records.

## 2. Assessment periods

An assessment period is a configured competitive period with:
- Stable assessment period ID and display name.
- Start/end timestamps and timezone/display policy.
- Lifecycle: scheduled, active, closing, finalized, archived.
- Eligible quiz or competition rules.
- Approved assessment period-points aggregation formula and tie-breaks.
- Finalization and correction policy.
- Optional assessment period-specific achievements, only when defined.

Assessment period standings must be derived from eligible finalized quiz or competition results. The aggregation formula is still a product decision. Candidate models include placement points, normalized performance points or a hybrid; no model is selected here.

Required behavior:
- Exclude draft, cancelled, disqualified or otherwise ineligible quizzes and competitions unless explicit policy says otherwise.
- Define how result corrections and appeals update assessment period standings.
- Prevent double-counting a quiz or competition/result.
- Snapshot or reproducibly calculate final standings.
- Keep assessment period records after archive.
- Never reset lifetime Points, level or permanent achievements when an assessment period ends.

## 3. Points ledger

Points is a progression ledger, not a competitive scoring system.

Each award record should include:
- Stable award/event ID for idempotency.
- Participant UID.
- Event type and source entity ID.
- Points delta.
- Rule/version identifier.
- Created timestamp and actor/source.
- Status or reversal reference where needed.

Rules:
- Award from trusted backend after verifying the source event.
- Idempotent processing prevents duplicate awards on retries.
- Define caps and anti-farming policy before launch.
- Support auditable reversals for invalidated results.
- Do not award for page views, navigation, repeated retries or unverified client claims.
- Points amount table is not approved; no numeric reward should be hardcoded until signed off.

Candidate Points events for balancing:
- First eligible completed quiz.
- Eligible completed quiz or competition participation.
- Verified accuracy milestone.
- Participation milestone across distinct quizzes and competitions.
- Assessment period participation milestone.

Do not reward raw speed unless explicitly approved and consistent with competition rules.

## 4. Progress levels

Progress level is derived from cumulative lifetime Points through a versioned threshold curve. The curve is not yet selected.

Requirements:
- Monotonic progression under normal awards.
- Stable calculation across clients.
- Explicit handling for Points reversals.
- No competitive advantage or access privilege from a level unless separately approved.
- UI shows current level and progress to next level only when thresholds are configured.
- Progress level titles and threshold table require product approval.

## 5. Milestones

Each achievement definition requires:
- Stable achievement ID.
- Name, description and icon/art reference.
- Trigger event and exact criteria.
- One-time/repeatable/assessment-period classification.
- Evaluation version.
- Award timestamp and source event.
- Revocation/reversal policy if its source result is invalidated.

Candidate categories: first completed quiz, participation milestones, accuracy milestones, discipline breadth, comeback/improvement and assessment-period participation. Final achievements and thresholds remain to be approved.

Milestones are recognition only. They do not alter quiz scoring or assessment period points unless a separately approved rule explicitly says otherwise.

## 6. Participant profile

Profile aggregates:
- Public display identity and avatar.
- Lifetime Points and level when enabled.
- Current assessment period summary.
- Earned achievements.
- Verified competition history and placements.
- Supported discipline statistics.
- Profile visibility preferences only if designed and secured.

Never expose private contact details, private quiz or competition data, internal moderation notes, FairPlay evidence or account governance state.

## 7. Leaderboards

Required scopes:
1. Quiz or Competition leaderboard — existing trusted finalized results.
2. Assessment period leaderboard — approved aggregation over eligible finalized quizzes and competitions.
3. All-time leaderboard — optional and blocked until its metric and tie-breaks are defined.

Each leaderboard must show its scope and finality (live/provisional/final). Do not combine Points with quiz score. Use stable tie-break behavior from the relevant system.

## 8. Anti-abuse and integrity

- Points and achievements are awarded server-side only.
- Idempotency keys prevent duplicate event awards.
- Eligibility checks exclude invalid, abandoned or disqualified events according to approved policy.
- Result reversals reconcile assessment period points and awards.
- No client can write its own Points, level, achievement or leaderboard rank.
- Audit award rule versions and corrections.
- Do not use intrusive surveillance or automatic punitive decisions.

## 9. Product decisions required before activation

1. Assessment period duration/cadence and naming.
2. Assessment period points formula and tie-breaks.
3. Points event values, caps and anti-farming rules.
4. Progress level threshold curve and titles.
5. Milestone catalog, thresholds and repeatability.
6. Whether streaks exist and exact qualifying-day rules.
7. Public profile visibility defaults and privacy controls.
8. Whether an all-time leaderboard is useful and what it measures.

Until approved, design the UI states but do not fabricate or persist placeholder game-system data.
