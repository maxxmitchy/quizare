# QUIZARE — Progression System Implementation Specification

**Product identity:** Professional quiz and assessment platform.
**Status:** Foundation design. Award rules and activation require product approval.

## 1. Purpose
Provide meaningful, persistent feedback that encourages continued participation without making QUIZARE a game product. Participant-facing concepts are Points, Progress and Milestones. Quiz scores and official rankings remain separate.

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
Use an append-only ledger. Each entry includes immutable entry ID, participant UID, signed integer points delta, event type and trusted source record ID, idempotency key, rule version/configuration ID, creation timestamp, actor/service identity, and optional reversal reference/reason.

A retry with the same idempotency key must return the existing award, not create another. Corrections use compensating reversal entries; never rewrite historical entries. Administrative adjustments require a reason, authorization and audit event.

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
