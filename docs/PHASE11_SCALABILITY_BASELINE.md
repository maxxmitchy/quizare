# Phase 11 — Scalability baseline

**Measurement date:** 16 December 2026  
**Commit under test:** `96663be1160c924c670ce56a9504f1cf8f143e9a`  
**Environment:** GitHub Actions, Firebase Auth + Firestore emulators, Node.js 24  
**Workflow:** [QUIZARE CI run 49692561276](https://github.com/maxxmitchy/quizare/actions/runs/49692561276)

## Test shape

The benchmark exercises 12 concurrent participants through a one-question live attempt, then runs four simultaneous read bursts: 12 requests each to discovery, registration history, result history and the administrator directory (48 read requests in the burst). It records p50/p95 request latency, HTTP success/error counts, response row counts and before/after process-memory deltas.

## Measured results

### Live attempt

| Operation | p50 | p95 |
|---|---:|---:|
| Start attempt | 486.55 ms | 487.67 ms |
| Deliver question | 236.39 ms | 259.00 ms |
| Answer and scoring/finalization | 2,570.00 ms | 3,697.50 ms |

### Concurrent read bursts

| Endpoint | Concurrent requests | p50 | p95 | Successful | Errors | Average rows |
|---|---:|---:|---:|---:|---:|---:|
| Public discovery | 12 | 300.90 ms | 318.47 ms | 12 | 0 | 24 |
| Registration history | 12 | 316.58 ms | 318.62 ms | 12 | 0 | 1 |
| Result history | 12 | 315.67 ms | 317.67 ms | 12 | 0 | 1 |
| Admin directory | 12 | 380.22 ms | 382.03 ms | 12 | 0 | 20 |

<text>Overall: 48/48 successful read requests; observed error rate 0% for this emulator burst.</text>

### Process memory

| Measurement | Before/after delta |
|---|---:|
| Heap used | +38,625,560 bytes (about 36.8 MiB) |
| RSS | +27,787,264 bytes (about 26.5 MiB) |

These are process-level before/after deltas during the burst, not peak-memory or per-request allocations. They can be affected by garbage collection and test-runner state.

## Firestore read/write budget notes

The benchmark logs the source-derived minimum for the initial one-question attempt:

| Attempt operation | Logical document reads |
|---|---:|
| Start | 8 |
| Question delivery | 4 |
| Answer and finalization | 15 |
| **Initial one-question flow** | **27** |
| Duplicate completed-answer replay | 4 additional reads |

The read-only bursts perform no application writes. Their read shape is query-result-dependent:
- Discovery: one public challenge page query plus the first-page featured challenge lookup.
- Registrations: one registration page query plus one user-profile lookup.
- Result history: one result page query plus one aggregate count query.
- Admin directory: one user-profile page plus one Firebase Auth `getUsers` batch.

These are query-shape budgets, not exact billed-read measurements. Firestore emulator logs do not provide production billing-grade read/write counts.

## Interpretation and limits

- These numbers establish a reproducible **emulator baseline**, not a production SLO or capacity claim.
- The benchmark covers 12 concurrent users and a 48-request read burst. It does not establish behavior at 100, 500 or 1,000 concurrent users.
- Emulator timings exclude real mobile networks, production Firestore regional latency, Cloud Run cold starts, production index state, external provider latency and real-world traffic distributions.
- The memory values are deltas, not peak RSS/heap profiles.
- No GET endpoint in the burst performs application writes. Attempt-flow read counts are source-derived minimums; transaction retries and contention can increase them.
- The existing API rate limiter remains enabled. This benchmark does not attempt to find its saturation threshold.
- The benchmark emits one structured summary line per run; it does not add per-request debug logging.

## Phase 11 exit decision

The application-level scalability work is complete for this phase: the audited high-volume user collections use bounded cursor pages; clients exhaust pages where a complete history/summary is required; role-scoped cursors are account-bound; per-quiz workspace hydration is concurrency-limited; result and leaderboard paths are paginated; and the benchmark now covers arena, discovery, registrations, result history and admin reads.

**Production capacity is not certified by this emulator baseline.** Production cold-start, peak-memory, billed Firestore read/write and higher-concurrency validation belong in the runtime/observability and release-readiness work that follows. The outstanding Playwright browser job is tracked separately and is not a reason to reopen the completed pagination/scalability implementation.
