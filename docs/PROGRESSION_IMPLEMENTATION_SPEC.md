# QUIZARE — Progression System Implementation Specification

**Product identity:** Professional quiz and assessment platform.
**Status:** Backend foundation implemented on `main`; local verification pending. Award rules and activation remain product-owner decisions.

## 1. Purpose
Provide meaningful, persistent progression that powers QUIZARE's engaging game experience while preserving professional assessment integrity. Points, levels and milestones support the participation loop; quiz scores and official rankings remain separate and authoritative.

## 2. Authority and boundaries
The trusted backend is the sole writer of progression records. The frontend may display server-returned summaries but cannot grant, edit, reverse or calculate authoritative awards.

Keep separate:
- Quiz attempt and answer records.
- Verified quiz score and official placement.
- Points ledger and lifetime point balance.
- Progress level derived from a versioned threshold configuration.
- Milestone definitions and participant awards.
- Assessment-period participation and standings.
- Administrative adjustments and audit records.

## 3. Points ledger
Use an append-only ledger. Each entry includes immutable entry ID, participant UID, signed integer points delta, event type and trusted source record ID, idempotency key, rule version/configuration ID, creation timestamp, actor/service identity, and optional reversal reference/reason. Every active ruleset must define both per-quiz and UTC daily points caps; award processing enforces both transactionally.

A retry with the same idempotency key must return the existing award, not create another. Each finalized quiz is pinned to the ruleset version selected when its progression job first begins, so a later ruleset activation cannot change the policy halfway through a retry. Corrections use compensating reversal entries; never rewrite historical entries. Administrative adjustments require a reason, authorization and audit event.

## 4. Award processing
Awards may only be considered after the backend verifies an eligible source event, such as a finalized and eligible quiz result. Exact eligible events, values, caps, cooldowns, repeat rules and disqualification behavior are not approved yet.

Processing:
1. Validate source record and finality.
2. Resolve an active approved ruleset.
3. Check participant eligibility and anti-abuse constraints.
4. Check idempotency key.
5. Append the ledger entry transactionally.
6. Update or derive participant summary.
7. Record audit metadata.
8. Return the persisted summary.

Do not award for page views, client events, navigation, repeated retries, abandoned attempts or unfinalized results.

## 5. Progress levels
Levels are derived from cumulative lifetime points using a versioned threshold table. Thresholds, labels and any cap remain undecided. The backend must provide deterministic calculation once a curve is approved. Levels must never grant scoring advantages, restricted content access or moderation privileges.

## 6. Milestones
Definitions are versioned and contain stable ID, name, description, eligibility predicate, scope, repeat policy, effective dates and rule version. Awards record participant, definition version, source event and timestamp. Evaluation is idempotent and server-side. Do not display locked or earned milestones without real definitions and persisted awards.

## 7. Assessment periods
An assessment period has stable ID, name, start/end timestamps, timezone policy, lifecycle and explicit eligible-quiz policy. Duration, standings formula, tie-breaks, corrections, appeals and archive rules remain product decisions. Do not use lifetime points as a proxy for period standings unless explicitly approved.

## 8. Administrative controls
Authorized administrators need to enable/disable progression, create/version award rules and level thresholds, manage milestone definitions, preview rule effects, inspect participant ledgers and summaries, issue reasoned compensating adjustments, review processing failures and inspect audit history.

All writes are backend-authorized and role-checked. Do not expose raw ledger mutation endpoints to participants or ordinary quiz creators.

## 9. Migration and rollout
- Existing verified quiz records remain the source history; do not backfill speculative points.
- Start with progression disabled and no active award rules.
- Test duplicate delivery, retries, result corrections, disqualification, concurrency and authorization in the emulator.
- Activate only after approval of the complete rules table.
- Roll back by disabling new award processing; preserve ledger history and use compensating reversals.

## 10. Decisions required before activation
1. Eligible award events.
2. Exact point values, caps, cooldowns and repeat rules.
3. Treatment of ties, corrections, disqualifications and appeals.
4. Level thresholds, labels and maximum level.
5. Milestone catalogue and criteria.
6. Assessment-period duration, eligibility, aggregation formula and tie-break.
7. Whether assessment-period rewards exist.

No values or defaults are to be invented by implementation.


## 11. Implemented backend surface

The trusted API now provides:
- `GET /v1/progression/me` — the signed-in participant's server-derived points, level, milestones and recent ledger entries.
- `GET /v1/progression/admin/status` and `GET /v1/progression/admin/rulesets` — administrator-only activation status and ruleset history.
- `POST /v1/progression/admin/rulesets` — validates and stores a draft ruleset.
- `POST /v1/progression/admin/rulesets/:id/activate` — explicit-confirmation activation of a complete ruleset; only one ruleset is active at a time.
- `POST /v1/progression/admin/disable` — stops new awards without deleting historical records.
- `GET /v1/progression/admin/accounts/:uid` and `POST /v1/progression/admin/accounts/:uid/adjustments` — inspect participant records and make reasoned, idempotent adjustments.
- `POST /v1/progression/admin/process-quiz/:quizId` — processes verified leaderboard entries from a finalized quiz. It is safe to retry and only increments each participant once for a quiz.
- `GET/POST /v1/progression/admin/assessment-periods` — create and inspect draft assessment periods. They cannot generate standings until a formula is approved and implemented.
- `POST /v1/progression/admin/ledger/:entryId/reversal` — administrator-only, idempotent compensating reversal for a positive quiz-award ledger entry; preserves the original entry and appends an audited negative entry.

The result-finalization client now attempts progression processing after official result finalization. A progression failure does not undo or misreport official results; an authorized moderator can retry from Administration → Progression.

The Admin Console includes draft ruleset creation, explicit activation, disabling and finalized-quiz processing. The private participant profile reads its progression summary from the trusted API.

## 12. Current activation state and known boundaries

- Progression remains disabled by default. No production ruleset or award values have been created.
- No default points, level curve or milestone catalogue is being silently applied. The JSON editor's example is only a draft illustration.
- Assessment periods are currently draft metadata only. Standings aggregation, tie-breaks, corrections and rewards are not implemented.
- Administrative adjustments and positive quiz-award reversals are append-only ledger entries with idempotency keys, reasons and audit events. Award reversals change the points balance only; they do not rewrite verified quiz counts or milestone history. A separate policy is still required for result disqualification, milestone revocation and corrections to official quiz outcomes.
- The current award events are finalized quiz completion and first-place quiz win. Disqualified entries are excluded because they are absent from the verified final leaderboard.
- Anti-farming caps/cooldowns and corrections for finalized results need an approved policy and follow-up implementation before enabling real awards.
