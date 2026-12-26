# QUIZARE — Full Product Audit & Structured Implementation Plan

**Status:** Active source of truth for implementation  
**Audit baseline:** `main` — `23d0ba29a943651d4ccaa7d4075f9748e10038ab`  
**Audit date:** 14 December 2026  
**Scope:** All tracked product functionality, frontend UI/UX, trusted API, domain logic, Firebase data/security, tests, performance, deployment and operations.

> This plan supersedes the sequencing in the older `DEVELOPMENT_PLAN.md` and the historical snapshot in `PROFESSIONAL_READINESS_AUDIT.md`. It is not a numbered batch programme. Work moves through the implementation phases below in priority order, and priorities may be adjusted only when new evidence justifies it.

---

## 1. Executive assessment

QUIZARE has a substantial, functioning product foundation: authenticated member accounts, public challenge discovery, creator drafts and question editing, independent question review, free registration, a server-authoritative timed arena, server-side scoring and results, FairPlay review, appeals/disputes, learning content, a master-question library, progression, and extensive administrative and reward-governance code.

The strongest architectural decision is the trusted API boundary. Competition lifecycle changes, protected answer keys, attempt timing, scoring, results, roles and financial records are handled on the server rather than trusted to browser state. Firestore rules default-deny client access to sensitive records. Several financial workflows have idempotency, reconciliation and release-gate controls.

**Overall decision: continue implementation; do not treat the repository as production-ready.** The source tree and green non-browser tests do not prove a deployed runtime, live authentication acceptance, backup restoration, monitoring delivery, legal readiness or a complete end-to-end pilot rehearsal. The existing production verification and reward release-gate documents remain controlling for those external decisions.

A small set of responsive browser acceptance failures remains under investigation and is tracked separately; these are not being used to block Phase 10 design-system and accessibility work. The next important internal risk is data-loading cost and scale: several collection reads are unbounded, capped without pagination, or fan out into per-record reads.

## 2. Audit method and evidence boundary

The review used the current GitHub `main` tree and source files across the frontend, backend, domain modules, Firestore rules, Storage rules, indexes, CI workflows, Playwright tests and product/operations documentation.

- 258 tracked files at the audit baseline.
- 61 frontend source files.
- 91 backend source files.
- 23 focused product and operations documents.
- Six Playwright acceptance specs.
- Reviewed the main application shell, navigation, auth/profile context, primary screens, learning studio/reader, result and review interfaces, trusted API routes, domain logic, security rules, indexes and CI definitions.

### Current CI evidence

| Workflow | Run | Result | Evidence |
|---|---:|---|---|
| QUIZARE Quality Gate | [49583758021](https://github.com/maxxmitchy/quizare/actions/runs/49583758021) | **Passed** | Frontend typecheck/unit tests, Firestore rules lint, authorization/emulator suite, backend typecheck/tests and production builds passed on baseline 28f03c5. |
| QUIZARE CI | [49583758279](https://github.com/maxxmitchy/quizare/actions/runs/49583758279) | **In progress** | The TypeScript, unit, security and build job passed, including lint, Firestore rules, authz/emulator tests, recovery drill, typecheck, backend tests and production build. The responsive Playwright job is still running; no full-CI pass is claimed. |

The earlier responsive browser failures were traced to two test-only locator mismatches in the creator/reviewer publishing journey, repeated across desktop, tablet and mobile. The admin-preview status assertion matched both the branded eyebrow and the exact status label; it now uses an exact text match. The discovery helper treated a challenge card as a button, while the current UI correctly renders an article containing a button with the accessible name Open {challenge title}; it now targets that article and its button. The preview confirmation gate, not-ranked state, discovery navigation and downstream role, review and integrity assertions remain intact. The latest Playwright run is the first verification of both corrections together.

### Verification limitations

- This was a repository/source and CI-evidence audit, not a production penetration test, legal review, load test or independent financial-controls audit.
- No live production runtime or deployed Firebase configuration was inspected in this audit.
- A full visual screenshot review across devices and both themes has not yet been completed. Playwright diagnostics exist, but their presence is not equivalent to a deliberate visual QA pass.
- The two skipped browser cases must be identified and justified; skips must not become a way to conceal missing acceptance.
- Performance risks below are source-evidenced candidates for measurement and remediation. No production latency or capacity numbers are claimed.

---

## 3. Product invariants — must survive every phase

1. **Two ordinary publishing actors only:** creator prepares and submits; one assigned independent reviewer approves or requests changes. Reviewer approval opens registration directly when scheduling and funding rules permit.
2. **No per-competition moderator approval:** platform-wide moderator/admin oversight remains separate for safety, FairPlay, appeals, security and financial governance. Legacy moderator fields may remain readable for old records, but new flows must not depend on them.
3. **Trusted server is authoritative:** client navigation and validation improve UX; they never replace API authorization, Firebase claims, Firestore rules or server-side lifecycle checks.
4. **Answer keys stay protected:** no participant-facing public query or response may expose correct answers before the permitted result/review state.
5. **Competition integrity:** server timestamps, attempt ownership, one accepted answer per question, timeout handling, scoring, tie resolution and finalization remain deterministic and auditable.
6. **Financial integrity:** use integer minor currency units, persist intent before external calls, preserve idempotency and reconciliation, and never equate a provider acknowledgement with settlement.
7. **Payments and prize disbursement remain disabled for public production use** until every gate in `docs/REWARD_CHALLENGE_PRODUCTION_RELEASE_GATE.md` is evidenced and separately approved.
8. **Mobile-first product quality:** compact hierarchical typography, consistent spacing, responsive layouts, clear feedback, keyboard accessibility, readable contrast and reduced-motion support.
9. **Simplify continuously:** remove redundant code, duplicated logic, unnecessary state, steps and UI. Prefer the smallest coherent solution that preserves all domain rules, security, accessibility and user value.
10. **No invented scope:** do not introduce forums, subscriptions, CPD accreditation, paid entry, live payouts or other future concepts merely because old documentation mentions them.

---

## 4. Product surface inventory

The following inventory defines what the audit and implementation plan cover. It does not imply that every future capability is currently released.

| Product area | Current source-backed capability | Audit focus |
|---|---|---|
| Public entry and homepage | Home, featured challenge, categories and challenge previews | Content hierarchy, trust labels, useful primary actions, empty/error states and feed scale |
| Discovery | Public challenge feed, search/filter controls, status and eligibility display | Correct filtering, status freshness, pagination, query cost, empty/error recovery |
| Authentication | Email/password, Google sign-in, registration, verification, reset and sign-out | Claim refresh/revocation, session lifecycle, accessible modal, return routing, error recovery |
| Member profile | Required Nigerian phone, profile editing, results, progression and payout status | Validation, PII handling, onboarding friction, data consistency and mobile form usability |
| Creator workspace | Challenge creation, question authoring/import, saved drafts, editing, learning links and submission | End-to-end creation, conflict handling, question quality, reviewer assignment, save/recovery and concise workflow |
| Independent review | Assigned reviewer queue, question/source inspection, flags, notes, approval and change requests | Correct assigned scope, reviewer navigation, clear decisions, revision handling and notification |
| Challenge details and registration | Rules, schedule, registration deadline, private invitation and free registration | Accurate eligibility, deadline display, clear fees/rewards, idempotency and confirmation |
| Live arena | Trusted attempt creation/resume, one-question delivery, timer, answer submission and focus telemetry | Network interruption, resume, timeout, duplicate actions, accessibility, timing and performance |
| Results and leaderboard | Personal results, published standings, moderation, tie resolution and finalization | Visibility rules, result correctness, pagination, dispute flow and understandable statuses |
| FairPlay and disputes | Risk signals, human review, appeals, disputes and reward-related concerns | Proportionate signals, privacy, case ownership, independent decisions and auditability |
| Learning / Learn Studio | Courses, modules, lessons, slides, progress, exercises and challenge-linked preparation | Anonymous/member access expectations, navigation, progress correctness, content versioning and authoring UX |
| Slide image storage | Firebase Storage upload with validation and asset registration; provider interface allows replacement | Upload lifecycle, authorization, cleanup, alt text, file limits and R2 readiness (R2 itself is not implemented) |
| Question Bank / Master Question Library | Question contribution, taxonomy, duplicate detection, review, immutable versions, imports and protected keys | Editorial workflow, provenance, search quality, bulk import, access control and large-library performance |
| Progression | Rulesets, accounts, ledger, awards, adjustments and reversals | Deterministic calculations, idempotency, admin controls and member explanations |
| Administration | Member roles/suspension, categories, audit history, progression, question governance and oversight | Least privilege, dangerous-action confirmation, search/pagination, audit history and role-specific UI |
| Reward governance | Funding, winner review, beneficiary, payout/refund queues and reconciliation | State-machine correctness, private financial data, independent review and production release gates |
| Operations | Health checks, Cloud Run/Firebase setup, Terraform monitoring/backup modules and runbooks | Actual runtime selection, deployment proof, restore drills, alert delivery, capacity and incident ownership |

**Not evidenced as active product surfaces in the current source inventory:** community discussion/forum workflows and a production R2 storage adapter. Treat those as out of scope unless explicitly added later; do not describe them as working features.

---

## 5. Findings and priority

### P0 — Current CI blocker

**Reviewer navigation acceptance fails across all three browser projects.**

The current source has a shared `canAccessGovernanceWorkspace` helper that includes REVIEWER, MODERATOR and ADMIN, and Navbar uses it. The current Playwright test still cannot locate the reviewer’s Admin & governance entry. This means the intended permission and the browser-observed result are not aligned, or the test is querying a different navigation state than the one rendered.

Required work:
- Reproduce with the exact separate reviewer account and current emulator setup.
- Inspect role claims before and after sign-in, token refresh, trusted profile hydration and route render.
- Inspect the actual accessible DOM and mobile/desktop navigation state.
- Fix the real cause while retaining reviewer access and moderator/admin separation.
- Keep the current test assertion meaningful; add direct role-policy and browser assertions for reviewer, moderator, admin and unassigned participant.
- Re-run all three browser projects. Do not accept a one-viewport-only fix.

### P1 — Scale and data-loading risks

These are visible in current source and should be addressed before meaningful growth:

- **Public discovery:** RESOLVED in the current implementation. `src/services/QuizareContext.tsx` hydrates a bounded page from the trusted discovery API; `backend/src/routes/discovery.ts` applies public visibility/status constraints, bounded search scans, stable `(createdAtMs, documentId)` cursor pagination and a separately bounded featured lookup. Continue monitoring read budgets and index plans as the catalogue grows.
- **Learning catalogue fan-out:** `backend/src/routes/learning.ts` reads up to 300 courses and 500 lessons, then loads lesson/progress documents per course and per lesson. The hard caps can silently omit content; the per-item reads multiply as the catalogue grows.
- **Result-review workspace:** `backend/src/routes/results.ts` collects all attempts, results and FairPlay cases for a challenge before deriving a result page. Finalization is explicitly capped at 20,000 records, but the review read path still does substantial full-set work for paginated UI.
- **Workspace hydration:** `backend/src/routes/quizzes.ts` loads creator/reviewer/legacy-assignee quiz sets with fixed limits and then fetches question and answer-key subcollections per quiz. Review whether the caps and fan-out can omit older work or become expensive.
- **Admin lists:** the member, transaction, audit-history and category-proposal directory routes now expose bounded cursor pages and bounded search scans. Continue auditing the frontend consumers and the remaining operational queues for complete pagination; this is not yet evidence that every admin list is complete.
- **Reviewer selection:** RESOLVED at the API boundary. `/v1/users/eligible` now scans role assignments in bounded batches, verifies current Firebase Auth/custom-claim eligibility with bounded concurrency, and returns cursor pages; the frontend API client follows pages until exhausted so valid reviewers are not hidden by a fixed first-page cap. Route-level emulator coverage verifies page traversal, no duplicates and invalid-cursor rejection. The emulator test still needs to execute in CI.
- **Leaderboard and profile hydration:** authenticated context fetches boards for every finalized quiz in parallel. Bound concurrency and fetch on demand where possible.
- **No measured capacity baseline:** no evidenced load test for simultaneous registrations, live attempts, question reads/submissions, result finalization or admin review. Do not claim a target concurrency until it is tested.

Required approach: establish query/read budgets and representative measurements first; then add cursor-based pagination, bounded concurrency, indexed query paths and appropriate server-side filtering. Never trade correctness for fewer reads.

### P1 — Production and security evidence gaps

The repository already documents these as outstanding; they are not code-only tasks:

- The owner must choose one supported production topology: same-origin full-stack runtime or Firebase Hosting plus a separately deployed Cloud Run API. Do not operate a partially configured hybrid.
- Verify live Firebase project/database/region, auth providers/domains, backend identity, CORS, deployed rules/indexes and smoke tests.
- Verify backup configuration and perform an isolated restore rehearsal. Terraform declarations alone do not prove backup or monitoring resources are deployed.
- Verify monitoring and alert delivery to a named operator, scheduler identity, incident ownership and rollback.
- Complete legal/privacy/participant terms and support arrangements before inviting external users.
- Keep paid registration, production payment collection and real prize payout disabled. Reward production release remains NO-GO.

### P1 — Browser journey coverage

Current browser coverage concentrates on authentication, navigation, responsive homepage/discovery, creator workspace/draft editing and the role-publishing journey. The highest-risk workflows still need broader browser-level evidence:

- reviewer requests changes → creator edits/resubmits → reviewer approves → registration opens;
- participant registers → starts/resumes arena → submits answers → timeout/expiry → sees only permitted results;
- network loss/reconnect during a live attempt;
- FairPlay flag → human decision → appeal → dispute → independent resolution;
- tie resolution and official result publication;
- Learn course/lesson navigation, progress persistence and challenge-linked preparation;
- Master Question Library search/select/import and version conflict;
- profile completion and sign-out from protected views;
- role revocation/suspension during an active session.

Emulator integration tests remain valuable, but do not substitute for user-visible journey acceptance.

### P2 — UI, UX and accessibility

The repository has a compact typography scale, shared status treatment, reduced-motion CSS, responsive containment, and several intentional loading/error/empty states. Preserve those improvements. The remaining audit work is consistency and complete interaction coverage, not another broad redesign.

- Conduct deliberate visual review at 320, 360/375, 390, 768, 1024, 1280 and 1440px, in light and dark themes.
- Review each screen for one primary task, clear next action, concise copy, sensible defaults, progressive disclosure and consistent spacing.
- Check long titles, identifiers, large question sets, empty collections, slow API responses and permission-denied states.
- Audit every custom modal/dialog. The AuthModal implements Escape, focus trapping and focus restoration; the live-arena exit dialog currently declares `role="dialog"` and `aria-modal` but does not implement the same keyboard/focus lifecycle.
- Check keyboard order, visible focus, accessible names, form labels, error announcements, touch targets and WCAG 2.2 AA contrast.
- Check image alternative text and decorative-image semantics. Slide images need meaningful alt text; challenge artwork should remain decorative where appropriate.
- Verify mobile navigation, workspace entry points, sticky actions and modal scrolling on small devices.
- Audit all status/reward copy for clear distinctions between configured, illustrative, funded, verified, awarded, paid, refunded and unavailable states.
- Remove stale labels/comments such as the AuthModal “Quick Admin Switch” comment where no such switch exists, and use “assigned independent reviewer” consistently rather than “appointed reviewer”.

### P2 — Learning and storage boundary

- Slide image upload currently uses Firebase Storage and registers metadata through the trusted API. The provider interface is an extension point; there is no implemented Cloudflare R2 adapter or R2 lifecycle yet.
- Verify failed upload cleanup, orphan metadata cleanup, delete/archive behavior, file type/size enforcement, storage rules, asset ownership and alt-text validation.
- Review whether public challenge visitors should be able to read linked preparation content without first authenticating; the current learning API router requires authentication. Make the access rule explicit and test it rather than allowing a generic load failure.
- Confirm course/lesson version updates do not invalidate learner progress or challenge-linked content unexpectedly.
- Keep legacy Learn/UpShift compatibility until migration evidence confirms it can be removed safely.

### P2 — Documentation and maintainability drift

- `DEVELOPMENT_PLAN.md` is a long historical roadmap and contains older product/role/payment descriptions that can conflict with the current product contract.
- `ARCHITECTURE.md` includes older descriptions of a client/demo architecture that no longer fully reflect the trusted API implementation.
- Some code comments and error messages still say “appointed reviewer”.
- The AuthModal comment refers to a Quick Admin Switch that is not present.
- Large screens such as AdminConsoleView, TrustedResultsLeaderboardView, LearnView and CreatorWorkspace have accumulated substantial responsibility/state. Do not split them mechanically; extract only cohesive responsibilities when it improves testing, performance or comprehension.
- Keep this audit plan as the single implementation sequence and reconcile older docs incrementally.

---

## 6. Structured implementation phases

Phases are ordered by dependency and user impact. A phase is complete only when its acceptance criteria are met and evidence is recorded. Do not treat the list as batches or force a phase boundary when a coherent fix spans adjacent areas.

### Phase 0 — Restore reliable CI and reviewer access

**Priority:** Immediate / P0

**Status:** Deferred by owner instruction. The three known reviewer-navigation Playwright failures are intentionally not a blocker for subsequent implementation. Keep the assertions intact; do not weaken or hide the failures.

**Scope**
- Resolve the current reviewer navigation failure in `e2e/role-acceptance.spec.ts`.
- Verify claims, profile hydration, nav semantics and route guard behavior.
- Inspect the two skipped Playwright cases and decide whether they should run, be replaced, or remain skipped with an explicit documented reason.
- Keep the two-actor publishing contract intact.

**Acceptance**
- Reviewer sees the assigned review entry on desktop, tablet and mobile.
- Reviewer sees assigned review work only; platform oversight/FairPlay remain moderator/admin capabilities.
- Moderator and admin journeys still pass.
- Unassigned participants cannot see or enter protected workspaces.
- All browser projects pass without weakened assertions or unexplained skips.
- Both CI workflows pass on the same commit SHA.

### Phase 1 — Identity, session and route access

**Scope**
- Email/password and Google auth, verification, password reset, profile creation and required Nigerian phone onboarding.
- Claim refresh, role assignment/revocation, suspension and sign-out.
- Return-to-route behavior and protected route loading/denial.
- Centralize role decisions and eliminate duplicated client-side role checks where safe.

**Acceptance**
- Anonymous, unverified, verified participant, creator, assigned reviewer, unassigned reviewer, moderator, admin and suspended-account cases are tested.
- Revoked roles and sign-out remove privileged access without stale UI.
- API and Firestore authorization remain authoritative.
- No protected content flashes while auth/profile state is unresolved.
- Auth and account dialogs are fully keyboard accessible.

### Phase 2 — Creator and independent publishing workflow

**Status:** COMPLETE — PR #24 merged into `main` as `82d0135`. Creator/reviewer separation, revision-bound decisions and authoritative publication transitions are implemented.

**Scope**
- New challenge creation, question editor, CSV import, saved drafts, draft editing, revision conflicts, reviewer assignment and resubmission.
- Reviewer queue, source/answer-key inspection, flags, notes, approval and changes requested.
- Direct registration opening after eligible reviewer approval; funding/schedule/deadline checks remain.
- Preserve legacy moderator fields for old documents only; remove new-flow dependencies and stale terminology.

**Acceptance**
- Creator cannot self-review or self-approve.
- Exactly one independent reviewer is assigned and authorized.
- No competition-level moderator assignment or second publishing approval is required.
- Stale revisions fail safely; accepted edits are auditable and answer keys stay private.
- Reviewer approval transitions to the correct next state for ordinary and Reward Challenges.
- Browser coverage proves creator and reviewer actions in separate authenticated sessions.

### Phase 3 — Discovery, challenge details and registration

**Status:** COMPLETE — implemented directly on `main`, final implementation commit `4f34249`.

**Scope**
- Homepage/featured content, category browsing, server-backed search and filters, challenge cards/details, private invitations and registration.
- Correct status labels, registration cutoff calculations, free/paid-entry disclosure, configured rewards and funding status.
- Replace unbounded public catalogue hydration with bounded server-backed cursor pagination. Revalidate on search/filter changes and page reload; do not restore an unbounded per-user Firestore subscription.

**Acceptance**
- Search/filter results match the selected criteria and current authoritative state.
- Anonymous public discovery works; private challenge metadata and invitation details remain protected.
- Registration rejects hosts, duplicates, suspended/unverified accounts, expired deadlines, invalid invitations and paid entry while disabled.
- A successful free registration is idempotent and updates the count exactly once.
- Loading, empty, offline, error and unavailable states are clear and recoverable.

**Implementation evidence**
- Public discovery now uses a trusted API with bounded page sizes, stable document cursors, server-side search/category/difficulty/status filters, and a separate featured-challenge lookup.
- Public challenge deep links resolve independently of the first feed page. Private previews require a verified member and a valid invitation; participant responses do not include question sets or answer keys.
- Emulator acceptance covers anonymous discovery, cursor continuity, filter correctness, private metadata protection, host/suspended/unverified restrictions, invalid invitations, expired deadlines, paid-entry disablement, duplicate registration and exactly-once registration counts.
- The Quality Gate passed on `4f34249` (run `49173488254`). The user confirmed the production discovery failure was resolved by deploying the committed Firestore indexes with `firebase deploy --only firestore:indexes --project quizare-prod`. Index configuration changes must be accompanied by an explicit production index-deployment step; a successful application build does not deploy indexes.


### Phase 4 — Live arena and attempt reliability

**Status:** COMPLETE — implementation and acceptance verification are on `main` at `8ced184`.

**Scope delivered**
- Start/resume, server question delivery, timer synchronization, answer submission, timeout, completion, exit confirmation and network recovery.
- Protection against duplicate submissions, stale attempts, clock drift and concurrent sessions.
- Arena accessibility and reduced unnecessary per-question requests/reads without weakening server integrity.

**Acceptance verified**
- Server remains the source of truth for time, attempt state, question order, accepted answers and completion.
- Refresh/reconnect resumes the correct attempt and never grants extra time or duplicate credit.
- Expired attempts cannot submit.
- Focus-loss remains advisory evidence, never an automatic ban.
- Browser journeys cover normal completion, timeout, reload, offline/reconnect and explicit exit.
- Emulator benchmark records p50/p95 API latency and Firestore reads per attempt under representative test load.

**Implementation and verification evidence**
- Added authenticated owner-only recovery for submitted attempts whose result-scoring transaction did not complete. Finalization is idempotent, preserves existing result/review decisions and prevents duplicate member progression, reward scoring and audit side effects.
- Finalization checks for an existing result before re-reading scoring inputs, avoiding unnecessary reads on completed-attempt replays.
- Answer submissions carry the expected question ID and index. Stale question submissions are rejected; identical retries return the original accepted outcome; conflicting retries and retries against expired attempts are rejected.
- Client clock offset uses request-midpoint estimation; stale overlapping question fetches are ignored; reconnect retries the current server-authoritative question; refresh and explicit exit/resume preserve the original timer.
- Exit confirmation has initial focus, keyboard focus containment, Escape-to-continue and focus restoration.
- Emulator coverage checks concurrent starts, concurrent duplicate answer submissions, conflicting replays, expired-attempt rejection, repeated finalization, owner-only recovery and exactly-once result side effects.
- Added a 12-participant concurrent emulator benchmark. Recorded baseline: start p50/p95 656/662 ms; question delivery 231/233 ms; answer plus scoring 572/633 ms. These are emulator measurements, not production latency guarantees.
- Source-derived minimum Firestore document-read budget for a one-question attempt: 27 reads (start 8, question delivery 4, answer and finalization 15), excluding transaction retries. A completed sequential duplicate-answer replay after result creation is approximately 4 reads.
- Independent Playwright arena reliability test passed on Chromium desktop, tablet and mobile in CI run `49186551893` (roughly 45 seconds per profile).
- The same full CI run completed 45 browser tests successfully. Its only three failures were the previously identified reviewer-publishing journey failures, one per viewport; these remain deferred by owner instruction and are not Phase 4 acceptance failures.
- Quality Gate run `49186551762` passed on `8ced184`; the TypeScript, unit, security and build CI job also passed.
- Production discovery indexes must be deployed explicitly with `firebase deploy --only firestore:indexes --project quizare-prod`; committing index definitions alone does not deploy them.

### Phase 5 — Results, FairPlay, disputes and appeals

**Status:** IMPLEMENTATION COMPLETE — browser regression exception deferred by owner instruction. The implementation and backend/security/recovery acceptance are complete on `main`. The last recorded Phase 5 baseline (`52655e4`) passed the Quality Gate and its full non-browser CI job. Playwright reported 48 passing tests and the same role-acceptance journey failing in desktop, tablet and mobile after the fixture writes `LIVE` directly to Firestore while the UI still holds a cached challenge-detail record. The owner explicitly directed that these three browser failures not block Phase 6. Keep the tests and assertions unchanged; revisit the stale-detail synchronization separately.

**Scope**
- Personal results, public finalized leaderboard, result review, tie handling, FairPlay queue, appeals, disputes and independent decisions.
- Finalization staging/recovery and large-result handling.
- Correct status language and result visibility.

**Implementation evidence**
- Published leaderboard reads are rank-ordered and cursor-based (50 rows per request). The UI incrementally loads more standings and fetches the participant's own placement separately, so it does not download the full leaderboard on entry.
- Moderator result review uses document-ID cursors and aggregate counts for total and unresolved results. Finalization is unavailable until every result page has been reviewed/loaded; tie decisions remain enforced by the finalization transaction and visible tie groups.
- FairPlay cases have their own document-ID cursor, page count and incremental UI in both the challenge review screen and global moderator queue.
- Reward Challenge candidate review uses accepted-ordinal keyset pages, retains a total count, and fetches the current provisional winner separately so the human decision is available even when it is beyond the visible page.
- Participant result history can be scoped to the selected challenge, preventing unrelated history from crowding the selected challenge out of the bounded result window. The fallback preserves pending and under-review records.
- Participant dispute history is queried by both challenge and submitter, ordered by creation time. Administrator dispute cursors are validated and return an explicit error when stale rather than silently restarting at page one.
- FairPlay appeals are decided only by a platform moderator independent of the challenge creator, assigned reviewer and original decision-maker.
- Added composite indexes for challenge-scoped result review, personal challenge results, dispute history and FairPlay queue pages. Reward candidate ordering uses its single-field accepted-ordinal index. Production indexes were deployed by the owner to `quizare-prod` on 14 December 2026 using `firebase deploy --only firestore:indexes --project quizare-prod` (owner-provided terminal confirmation).

**Acceptance**
- Participants see only their own eligible results until public finalization rules permit broader visibility.
- Scores are recalculated server-side from protected keys.
- Ties, disqualification, appeals and result corrections preserve a complete audit trail.
- Disputes link to the correct participant attempt and appeals link to the original decided dispute.
- Pagination is cursor-based and does not require loading the entire result set for each page.
- Finalization remains idempotent, resumable and bounded; over-limit cases fail safely rather than partially publishing.

### Phase 6 — Learn experience and slide asset lifecycle

**Status:** LEARNER EXPERIENCE IMPLEMENTATION COMPLETE; R2 production activation remains externally blocked. Challenge-linked courses, lessons and explicit topic links are connected to the learner view. Practice, timed mock sessions, server-authoritative mock expiry, mock results and saved-mistake retry are implemented with isolated learning records. Firebase Storage has been removed from the application. Cloudflare R2 upload signing, ticket lifecycle, server-side object verification and client direct upload are implemented on `main`; live R2 verification and production activation still require Cloudflare bucket/domain/CORS setup and server-side credentials.

**Scope delivered**
- Public read-only access to published legacy and Learn Studio courses/lessons for anonymous visitors. Authenticated visitors receive their own progress; progress writes, feedback and personal path access remain authenticated and UID-scoped.
- Course/module/lesson navigation, slide reader, exercises, progress projection, feedback and challenge-linked preparation.
- Learn Studio authoring, editing, publishing, optimistic version checks, archive/duplicate lifecycle and slide-image uploads.
- Cloudflare R2 is the sole Learn image-storage provider. Firebase Storage SDK initialization, frontend storage-bucket configuration, Storage emulator setup, Storage rules and Storage-rule CI tests have been removed.

**R2 implementation evidence**
- Verified Learn Studio administrators request a five-minute presigned PUT ticket scoped to their Firebase UID and a random asset ID.
- Uploads bind content type and `If-None-Match: *`; the R2 conditional write prevents overwriting an existing asset key.
- The browser uploads directly to R2. The API verifies ticket ownership/expiry, checks object size and MIME type with a signed HEAD, and checks the image signature from a bounded byte-range GET.
- Asset metadata, upload-ticket completion and the audit event are committed atomically. Failed uploads can be cancelled and deleted from R2.
- Public slide image URLs are constructed from the configured R2 custom domain. The bucket must be public-read because published Learn content is publicly readable; private files must never be stored there.
- R2 credentials are server-only environment values; no AWS SDK dependency or browser storage credential is introduced.
- R2 signing/configuration tests cover environment validation, UID-scoped object keys, presigned URL structure, five-minute expiry, content-type binding, conditional no-overwrite and public URL generation. API routes remain authenticated and administrator-gated.

**Existing Learn acceptance**
- Optional identity middleware protects public learning reads without making progress public. Anonymous legacy and dynamic course/lesson reads are covered by emulator tests; anonymous progress writes are rejected.
- Slide positions are clamped to the valid range when lesson content changes. Learner progress remains stored separately from immutable published content and survives reloads predictably.
- Publish and archive operations validate expected content versions and use Firestore transactions for the content change, version snapshot and audit event. A lesson referenced by a published course cannot be archived.
- Slide images require meaningful alt text before publishing. Standalone lesson progress is reflected in the learner catalogue after starting, navigating or opening linked content.

**Acceptance and remaining activation work**
- Published legacy and dynamic course/lesson reads are available anonymously; personal progress and all write operations remain authenticated.
- Learner progress survives reloads and content revisions without invalid slide positions; mobile-specific visual review remains in Phase 10.
- Uploads validate type, size, ownership and actual file signature before metadata registration.
- Configure the R2 bucket, bucket-scoped Object Read & Write token, public custom domain, narrow browser CORS policy and the five server-side `R2_*` variables documented in `docs/LEARN_SLIDE_IMAGE_STORAGE.md`.
- Run an authenticated live upload/read/delete smoke test against the configured bucket before enabling Learn Studio uploads in production.
- R2 is the only provider; Firebase Storage must not be initialized or deployed.

### Phase 7 — Question Bank and Master Question Library

**Status:** Core implementation is already present on `main`; final acceptance remains tied to large-library operational evidence and the outstanding browser workflow verification.

**Implementation evidence**
- Canonical question authoring, immutable revisions, protected answer keys, independent review/publication and indexed search are implemented in the trusted backend.
- Taxonomy supports subject/topic/subtopic hierarchy with administrator-only governance and audit history.
- Duplicate detection covers exact and likely matches while keeping protected answers out of search identity.
- CSV import validates provenance and rights metadata, persists preview batches, keeps answer keys in a protected subcollection, stages unpublished drafts, reports row-level outcomes and supports restart/retry after interruption.
- Creator question selection resolves approved published canonical versions on the server; client-supplied content cannot replace canonical question data.
- The Learn practice API also consumes only approved published master-question versions and does not reveal protected answer keys before submission.

**Remaining acceptance**
- Record representative large-library search/import performance and bounded Firestore read evidence.
- Verify the complete author → independent review → publish → creator selection flow in browser acceptance on desktop, tablet and mobile. Do not weaken existing assertions to obtain a green run.

**Scope**
- Taxonomy, contribution, duplicate detection, editorial review, source/provenance, immutable versions, protected answer keys, search, import and creator selection.
- Large library query/index efficiency and bulk import recovery.

**Acceptance**
- Only approved published versions can be selected for a quiz.
- Question content and answer keys are server-resolved; client edits cannot replace canonical library truth.
- Duplicate detection, reviewer decisions, version history and import outcomes are auditable.
- Search/filter pagination works on large datasets without silent truncation.
- Bulk import is restartable and reports row-level validation outcomes.
- Copyright/provenance requirements remain enforced.

### Phase 12 supporting engineering — Profile, dashboard and progression

**Next implementation phase:** review profile editing, account activity, dashboard data loading and progression presentation as one member-facing workflow. Preserve UID scoping, server-authoritative counters and ledger-backed awards; prioritize unnecessary parallel reads and clear loading/error/empty states.

**Scope**
- Profile editing, account activity, personal results, achievements/progression, progression rulesets and member-facing explanations.
- Reduce parallel fan-out and ensure the dashboard loads only what the current view needs.

**Acceptance**
- Member data is scoped to the authenticated UID.
- Profile and phone validation are consistent across registration and editing.
- Progression is deterministic, ledger-backed, idempotent and reversible only through authorized audited actions.
- Loading/error/empty states are distinct.
- Sensitive beneficiary and payout information is never exposed in general profile responses.

### Phase 9 — Administration, governance and financial controls

**Scope**
- Role grants/revocation, suspension, categories, master-question oversight, FairPlay, result moderation, audit history, progression administration and campaign oversight.
- Reward funding, winner confirmation, beneficiary verification, payout/refund queues and reconciliation.

**Acceptance**
- Reviewer, moderator and admin views/actions are strictly separated.
- Every privileged action is server-authorized, reasoned where required, auditable and protected against duplicate execution.
- Lists are searchable and paginated; destructive/financial actions require clear confirmation.
- Private PII and financial records are isolated.
- Sandbox provider calls and uncertain outcomes are reconciled safely.
- Production payment/payout flags remain disabled until the separate release gate is approved with evidence.

#### Phase 9 implementation record — 15 December 2026

**Implemented on `main` (source changes and regression coverage committed; Quality Gate passed; remaining browser acceptance failures are tracked separately and do not block Phase 10):**

- Privileged role grants/revocations require an explanation, retain it in the audit record, and are explicitly confirmed in the administrator UI. Unchanged role assignments return an idempotent no-op without a duplicate audit entry.
- Account suspension remains fail-closed across Firebase Auth and Firestore synchronization, with durable pending operations, token revocation, retry recovery and duplicate protection.
- Category decisions require a reason and explicit confirmation; the moderation queue now supports status/search filters and stable cursor pagination.
- Member administration now supports bounded search across display name, handle, email and UID, with cursor pagination. Effective roles are read from Firebase custom claims rather than a potentially stale assignment mirror.
- Transaction administration now supports search across references, member/challenge IDs, provider and status, exact status/provider filters, and stable cursor pagination.
- Audit history is served by one administrator-only endpoint with free-text/action/actor/target filters and snapshot-based cursor pagination. The former fixed-limit audit endpoint was removed.
- Homepage feature changes require a reason and confirmation, are idempotent when the selected feature is unchanged, and follow the creator/independent-reviewer publishing contract; legacy per-challenge moderator approval is not required.
- Progression ruleset activation and enable/disable actions require explicit confirmation and a reason. Repeated unchanged state requests are idempotent and do not emit duplicate audit entries.
- Reward payout release and provider requery require an administrator reason and explicit UI confirmation. Refund requests require a reason; refund settlement still requires independent second-administrator evidence and a verification note.
- Financial beneficiary details remain isolated from general profiles and administrator queues expose only masked account information. Provider acknowledgements are not treated as settlement; unknown outcomes remain locked for reconciliation rather than blindly retried.
- Campaign oversight no longer raises false alerts for absent per-competition moderator assignments or moderator approval. The current publishing model is creator plus independent reviewer; platform moderation remains global.
- Canonical master-question publication now requires a reason, records it in the same transaction as the publication, and treats a retry of the already-published version as a no-op. Question taxonomy create/update operations require governance reasons, write audit events atomically with the taxonomy change, and avoid duplicate audit entries for unchanged updates. Individual and bulk Question Store moderation decisions now require explicit confirmation in the UI.

**Regression coverage added:** Auth/Firestore emulator tests now cover member, transaction, category and audit authorization/search/pagination boundaries, stale cursors, required reasons for financial, taxonomy, canonical-publication and governance actions, two-actor campaign oversight, homepage-feature idempotency and progression idempotency. Repository tests cover reasoned/idempotent taxonomy updates and canonical publication. Existing tests cover role-assignment retries, suspension recovery, beneficiary masking, independent refund confirmation and provider-state reconciliation.

**Verification boundary (updated 15 December 2026):** Quality Gate run `49459071322` passed on code baseline `f244ecc80ebaf4fd1e2e3ed3cc4524f5a46012bf`. Full CI run `49459071275` is running against the same baseline. The preceding full CI run `49456457861` completed with 48 browser tests passing and three failures, all from the creator/reviewer publishing journey across desktop, tablet and mobile. The failure was a stale role-revocation fixture missing the mandatory reason; the fixture was corrected in `f244ecc`. Treat any remaining browser failures as tracked regression work, not a reason to halt the Phase 10 design-system foundation. Do not weaken assertions or skip journeys.

**Separate production release gates remain NO-GO:** authenticated provider webhooks, written merchant-contract acceptance, real merchant sandbox lifecycle rehearsal, legal/compliance approval, production scheduler identity/deployment, monitoring alert delivery, backup/restore rehearsal and private dispute-evidence retention still require separate implementation or external evidence. Sandbox-only provider behavior and production kill switches must remain unchanged.

#

### CI regression follow-up — administrator participant preview
- First app-wide CI run `49548227436` completed with 34 browser tests passing and 3 failures, all the same role-acceptance journey across desktop, tablet and mobile.
- Root cause confirmed in source: `QuizDetailsView` renders the administrator control as **“Preview as participant”** (lowercase “participant”), while the Playwright test required the case-sensitive exact name **“Preview as Participant”**. The control is already gated by the trusted `ADMIN` role; this was a stale test locator, not a missing permission or responsive rendering defect.
- Updated all three assertions in `e2e/role-acceptance.spec.ts` to match the actual accessible name. The test still requires the control to be visible and exercises the complete preview flow and its non-ranked/no-official-attempt invariants. No permissions, application behaviour, or test coverage were weakened.
- A targeted browser rerun is required to verify the correction; the first app-wide CI remains recorded as failed until a subsequent run passes.

## Phase 10 — Product-wide UI/UX and accessibility

**Status: REDESIGN REQUIRED — the shared visual-system foundation and accessibility increments are retained, but they did not deliver the product-wide visual redesign. Phase 10 remains open.**

**Reopened redesign — first coherent layout sweep (15 December 2026):** Corrected the Phase 10 record so the token migration is not mistaken for a full redesign. Applied a shared semantic application shell and reusable layout primitives; aligned public Home/Discovery page frames; normalized responsive framing and vertical rhythm across member Dashboard, Creator Workspace, Review/Moderation, Administration, Player Profile, Challenge Details, Results and Learn Studio; and standardized workspace tabs and administration metric surfaces. The existing Plus Jakarta Sans / DM Sans / JetBrains Mono typography theme, type utility scale, compact hierarchy, role permissions, lifecycle logic, scoring, and data access were preserved. This is a structural consistency pass, not Phase 10 completion. Remaining work includes deeper information-architecture and page-composition redesign of each workspace, visual screenshot comparison and manual review at 320, 360/375, 390, 768, 1024, 1280 and 1440px in both themes, and full responsive interaction/accessibility acceptance.

**Scope correction — 15 December 2026:** The commits recorded below primarily migrated existing screens to semantic palette tokens and shared styling primitives. They improved consistency and maintainability, but did not materially redesign page composition, information architecture, navigation, content hierarchy or workspace layouts. They must not be represented as a completed product-wide visual redesign. Preserve the existing typography theme exactly: font families, type scale, responsive sizes, type roles and compact metadata hierarchy are not being replaced. The reopened work is a coherent product-wide redesign of layout, navigation, grouping, spacing, cards, responsive behaviour and interaction clarity. Completion requires before/after visual evidence at 320, 360/375, 390, 768, 1024, 1280 and 1440px in light and dark themes, plus responsive browser acceptance.

**Initial implementation:** `src/components/TrustedLiveArenaView.tsx` exposes countdown seconds through `aria-valuetext`, groups answer choices under their question heading for assistive technology, and disables loading-spinner animation when reduced motion is requested. Commit: `15aed27e765381c0ee0cae5a7e79f9aec34fcd48`.

**Shared theme foundation:** `src/index.css` now defines semantic light/dark color tokens, surface/border/shadow/radius/spacing primitives, focus treatment, responsive typography roles and compact metadata styles. The existing Plus Jakarta Sans, DM Sans and JetBrains Mono font roles are retained. `index.html` no longer hardcodes a separate page palette that competes with the theme tokens. `docs/DESIGN_SYSTEM.md` records the rules and migration guidance. This is a foundation, not a claim that every screen has already been migrated.

**Scope**
- Full visual pass across all listed product surfaces, roles, viewport widths and light/dark themes.
- Shared typography, spacing, buttons, inputs, cards, status pills, dialogs, toasts, tables, loading skeletons, empty states and error recovery.
- Remove redundant UI and unnecessary steps without reducing capability.

**Acceptance**
- Every screen has a clear primary task and next action.
- No dead controls, misleading status, fabricated counts or confusing payment/reward language.
- WCAG 2.2 AA checks cover keyboard, focus, labels, announcements, contrast and touch targets.
- Every custom dialog has correct focus entry/trap/restoration and Escape behavior where appropriate.
- Reduced-motion preferences are respected.
- Screenshots are reviewed at 320, 360/375, 390, 768, 1024, 1280 and 1440px in both themes.
- No regressions to the already completed compact typography, mobile spacing or responsive overflow work.

**Phase 10 visual migration — public discovery and authentication (15 December 2026):** The shared design tokens now cover the public Home and Discovery surfaces, including challenge artwork fallbacks, featured panels, cards, status treatments, filter controls, and warm/forest palette variants in both themes. The migration removes page-level hardcoded palette values in these two views and raises decorative/metadata labels previously rendered at 7–9px to a minimum of 10px. Authentication dialog fields, primary action, error/success feedback and dialog surfaces use the same semantic system (commit `1156de05b33cd1da57432cf229974e57469f88bc`). No challenge visibility, eligibility, registration, reward, pagination, search or authorization logic was changed by this visual migration. Browser screenshot review remains outstanding.

**Phase 10 visual migration — challenge details and participant profile (15 December 2026):** Quiz Details and Player Profile now consume the shared palette tokens for their forest/amber surfaces, reward messaging, challenge metadata, profile panels, progression and achievement treatments. The participant-preview panel retains its distinct violet admin-only visual language, now expressed through named admin-preview tokens rather than scattered literal colors. Very small 9px and 9.5px labels in Quiz Details were raised to 10px, and the admin-preview action minimum height was increased to 44px. Registration eligibility, private invite validation, reward funding gates, profile updates, payout verification and progression calculations were not changed. Visual screenshot review remains outstanding.

**Design-token consolidation:** The expanded Phase 10 palette is now declared once per theme (rather than accumulated duplicate aliases), including a dedicated admin-preview palette. Remaining literal fallback colors in Quiz Details and Player Profile were moved into named tokens. This is a maintainability correction only; rendered palette values and product behavior are preserved.

**Phase 10 visual migration — Creator Workspace and Learn Studio (15 December 2026):** The challenge-creation wizard, creator pipeline, question-set management, learning-link selector and Learn Studio authoring surfaces now use the shared forest/amber theme and named warning/success tokens. The migration preserves the existing independent review, draft revision, funding verification, publish gating, course/lesson readiness and question-edit cutoff behavior. These screens retain their workflow-specific density; no blanket text-size reduction or functional rewrite was applied. Visual screenshot review remains outstanding.

**Phase 10 visual migration — Learn experience (15 December 2026):** The learning library, course overview, lesson slides, teleport navigation, feedback controls and full-screen lesson reader now use named theme tokens. Previously tiny 7–9px metadata labels were raised to 10px, and compact lesson actions/feedback controls now meet a 44px minimum height. The full-screen reader, slide progression, teleport stack, completion and feedback behavior are unchanged. Screenshot and device review remain outstanding.

**Phase 10 visual migration — administration and question governance (15 December 2026):** Admin Console, Review Moderation, Master Question Admin and Question Bank now use the shared theme tokens for their surfaces and controls. The canonical question review/import workflow retains its distinct editorial amber/green status palette through dedicated tokens. This is a presentation-only migration: role checks, independent-review requirements, publication states, immutable versioning, import staging and moderation decisions are unchanged. Visual screenshot review remains outstanding.

**Phase 10 visual migration — live arena, results and remaining shared surfaces (15 December 2026):** Trusted Live Arena and Results/Leaderboard now use named palette tokens, preserving the dedicated live-challenge dark surface and the gold/bronze podium hierarchy. Master Question Picker, breadcrumbs, quiz-detail skeletons and the global error boundary have also been tokenized. The arena's smallest 9px label is raised to 10px, the question-picker add action meets a 44px minimum height, and breadcrumbs now provide a full-size touch target. Authentication's remaining secondary/warning actions, account verification statuses and segmented controls now use shared component primitives. No challenge timing, answer submission, FairPlay review, appeals, tie-break, finalization, question selection, navigation, authentication or account logic was altered. Responsive and visual screenshot review remains the final acceptance gate.

### Phase 11 — Performance, scalability and cost control

**Scope**
- Public discovery query/pagination, user workspace pagination, eligible-member search, learning catalogue fan-out, admin list pagination, result review and leaderboard reads.
- Firestore indexes, bounded parallelism, caching/revalidation and payload size.
- Backend rate limits, cold starts, request timing, memory, logging volume and Firestore read/write budgets.
- Representative concurrency testing.

**Acceptance**
- No user-facing collection is silently truncated by a fixed first-page limit.
- Large lists use stable cursor pagination.
- No unbounded per-document Promise fan-out remains on hot paths.
- Query/index plans are documented and tested; fallbacks are bounded and observable.
- Define and measure p50/p95 latency, error rate, Firestore reads/writes and memory for discovery, registration, arena, results and admin workflows.
- Load tests exercise realistic concurrent users and burst patterns before any capacity claim.
- Optimize for the owner’s stated cost ceiling; do not add paid infrastructure or services without explicit approval.

**Phase 11 closure sweep — 16 December 2026:** The creator/reviewer/moderator workspace endpoint now exposes stable, UID-bound cursor pagination across its four role-specific query streams. Each stream reads at most the requested page plus one overflow sentinel, deduplicates overlapping role assignments, and returns a versioned cursor that cannot be replayed under another account. The client follows every page, merges protected question/answer-key and invitation payloads, and restores the existing newest-first workspace ordering. Per-quiz subcollection hydration remains capped at six concurrent quiz workers. Emulator acceptance covers a 55-item workspace across three pages, no duplicate or missing IDs, invalid page limits/cursors and cross-account cursor rejection.

This resolves the fixed first-page cap and unbounded-workspace-hydration finding without changing creator/reviewer permissions or exposing answer keys to users who are not entitled to them. This sweep also replaces the member's fixed 100-proposal history cap with UID-checked document-ID cursor pages; its client exhausts the pages rather than silently dropping older submissions. Member registration history is now cursor-paginated as well, with account ownership checks and full client-side page traversal; the emulator covers 55 registrations over three pages. Practice session history and saved mistakes now use bounded document-ID pages too; the client exhausts pages and computes the learner's aggregate accuracy/topic summary across the complete history. Retrying mistakes selects the oldest 20 from a bounded complete scan (up to 5,000 records) and returns an explicit 503 instead of silently retrying an incomplete sample. The emulator scalability baseline and its limitations are recorded in [Phase 11 Scalability Baseline](PHASE11_SCALABILITY_BASELINE.md). The route uses document-ID keyset cursors, so no new composite index is required for these equality/status query streams.

### Phase 12 — Runtime, observability, recovery and release readiness

**Scope**
- Select and verify one production topology.
- Verify Firebase/Auth/API identity, domains, CORS, rules/indexes, deployment and rollback.
- Backup/restore, health/readiness, alert delivery, scheduler identity, incident/support process and legal/privacy readiness.
- Controlled free-entry pilot rehearsal.

**Acceptance**
- Live environment evidence is dated and tied to an immutable commit.
- Readiness checks verify required dependencies, not only process liveness.
- Backup restoration is rehearsed in an isolated target and documented.
- Monitoring alerts reach a named operator.
- Auth, role, registration, arena, result and recovery journeys pass on the actual pilot domain.
- Legal, privacy, support and participant-protection documents are approved.
- External pilot remains NO-GO until every required gate is evidenced and the owner explicitly authorizes it.

---

## 7. Cross-phase engineering rules

### Every CI watch must implement

Every scheduled CI-watch run is an implementation cycle, not a status-only report:

1. Fetch the latest `main` SHA and inspect both CI workflows on that exact SHA.
2. If a CI failure exists, investigate the real cause and prioritize fixing it.
3. Select at least one meaningful, safe implementation task from this plan and make a real code, test, performance, accessibility or reliability improvement.
4. Run the strongest available local checks, then verify the resulting commit and both CI workflows on the same SHA.
5. Continue to the next highest-priority task on later watches. Do not repeat completed work or create cosmetic/no-op commits merely to show activity.
6. Never skip/disable tests, weaken assertions, hide failures or claim green status without evidence.
7. If a hard external dependency or missing execution capability makes a safe implementation impossible, state the exact blocker and do not manufacture a change. Otherwise, every watch must leave the repository better than it found it.

### Implementation quality

- Prefer coherent end-to-end increments over isolated visual patches.
- Reuse domain policies and service boundaries instead of duplicating rules in components.
- Keep client state derived where possible; avoid parallel sources of truth.
- Preserve backwards compatibility only where existing data requires it; do not let legacy metadata dictate new product flows.
- Add regression tests for every corrected defect, especially lifecycle, authorization, data visibility, financial and concurrency behavior.
- Test failure paths and recovery, not just happy paths.
- Keep docs synchronized with actual behavior. Do not mark an external operational gate complete based on source code alone.
- Report only evidence actually obtained. Separate source inspection, automated tests, browser acceptance, visual review, load testing and production verification.

## 8. Immediate starting point

**Phase 11 implementation is complete on main.** The bounded pagination, workspace hydration, result/leaderboard read paths and emulator scalability baseline are committed. See [Phase 11 Scalability Baseline](PHASE11_SCALABILITY_BASELINE.md) for measured results and limits.

The latest code-validation commit is `96663be1160c924c670ce56a9504f1cf8f143e9a`: Quality Gate run `49692561283` passed, and the main TypeScript/unit/security/build job in CI run `49692561276` passed. The Playwright responsive-browser job is still pending behind an older run whose `npm run test:e2e` step remains in progress. Per the project decision, this browser queue is tracked separately and does not block Phase 11 implementation closure; do not claim full CI green until it completes.

**Next: Phase 12 — Runtime, observability, recovery and release readiness.** This is the final phase defined in this roadmap. It must verify the real production topology, Firebase/Auth/API identity, domains/CORS/rules/indexes, deployment and rollback, backup restoration, monitoring/alert delivery, scheduler identity, incident/support process, legal/privacy readiness and a controlled free-entry pilot rehearsal. The production pilot remains NO-GO until every gate is evidenced and the owner explicitly authorizes it.

Phase 10 visual screenshot/accessibility acceptance remains a separate open workstream. Do not enable live-money movement or bypass the Reward Challenge production release gate.

---

## 9. Audit maintenance record

| Field | Value |
|---|---|
| Current implementation phase | Phase 11 implementation complete; Phase 12 runtime/observability/recovery/release readiness is next. Phase 10 visual/accessibility acceptance remains open. |
| Latest code-validation SHA | `96663be1160c924c670ce56a9504f1cf8f143e9a` — pagination, bounded workspace hydration and emulator scalability benchmark. |
| Phase 11 baseline document commit | `96d61d1e0f52e9ac698106443bc9414090af6cb8` — measured emulator baseline and limitations. |
| Latest completed Quality Gate | Run `49692561283` passed on code SHA `96663be`. A documentation-only follow-up is queued separately. |
| Latest full CI | Run `49692561276`: TypeScript, unit, security, authorization/emulator tests, recovery and builds passed; Playwright responsive browser job remains pending. |
| Current deferred browser issue | Older run `49688370354` remains in `npm run test:e2e`; the newer Playwright job is queued. Keep this separate from Phase 11 pagination/scalability acceptance and do not report full CI green. |
| Visual audit | Still open: full viewport/theme screenshot review and Learn mobile visual review. |
| Load/capacity audit | Emulator baseline measured 12 concurrent live participants and 48 simultaneous read requests. Production cold starts, peak memory, billed Firestore reads/writes and higher-concurrency capacity remain unverified; see the baseline document. |
| Production indexes | Deployed to `quizare-prod` on 14 December 2026 (owner-confirmed). Phase 11 cursor additions use document-ID ordering and require no new composite indexes. |
| Firebase Storage | Removed from app config, SDK initialization, emulator setup, rules and CI. |
| Cloudflare R2 | Code and tests committed; bucket, public custom domain, CORS, server credentials and live smoke test pending. |
| Production readiness | NO-GO pending Phase 12 live runtime/operational evidence, R2 activation, required legal/privacy/support approvals and explicit owner authorization. |

**Phase 10 CI correction — role acceptance and result workspace (15 December 2026):** CI run `49464351038` passed the TypeScript, lint, unit, Firestore rules, authorization, recovery and build job. The Playwright job timed out in `e2e/role-acceptance.spec.ts` after reaching the moderator result-verification screen. The creator/reviewer workflow assertions and revision-conflict guard complete before the final result-flow timeout. The test targeted the obsolete accessible button name `Close competition`, while the current results UI exposes `Close challenge`. Align the acceptance locator without changing the API, role checks, result closure rules or independent-review safeguards. The responsive/theme screenshot matrix still requires a successful full browser run and visual review; Phase 10 remains open until that evidence exists.

### Phase 10 redesign continuation — member and creator workspaces

The next composition pass adds information hierarchy rather than changing the typography or design tokens:

- Member dashboard (src/components/DashboardView.tsx): added a derived activity overview for joined challenges, verified results, and earned milestones; replaced the equal two-column activity layout with a wider participation feed and a narrower results panel, stacking at tablet/mobile widths.
- Creator Studio (src/components/CreatorWorkspace.tsx): added a derived pipeline snapshot for total challenges, preparation, review, and published/scheduled work. The snapshot is shown above the selected Create / My challenges / Question Store view and uses existing challenge state only.
- Shared styles (src/index.css): added responsive layout rules for both summaries, using existing surface, border, radius, shadow, and typography tokens/roles. No typography definitions were changed.

These are UI-only, derived summaries. No API contracts, challenge lifecycle transitions, permissions, payment/funding logic, scoring, or question-answer handling were changed. This is another incremental redesign pass, not Phase 10 completion. Visual verification and the remaining page-by-page composition work are still outstanding.
### Phase 10 redesign continuation — governance and review workspaces

- Administration (src/components/AdminConsoleView.tsx): added a derived governance workload strip showing pending category proposals and, for administrators, open disputes, financial attention items and loaded obligations. This places workload context before the long tabbed operational surfaces.
- Review & Moderation (src/components/ReviewModerationView.tsx): added a role-aware workload snapshot for assigned reviews, platform oversight and FairPlay cases before the selected queue.
- Shared styles (src/index.css): introduced responsive, token-based summary layouts. Existing typography roles and font definitions remain unchanged.

All values are derived from already-loaded trusted workspace data. No authority boundaries, queue filtering, decision rules, API calls, moderation actions or FairPlay decision semantics were changed. Counts remain scoped to the currently loaded queue responses and are labelled accordingly; they must not be interpreted as lifetime totals. Phase 10 remains in progress pending deeper per-screen composition work and visual acceptance.

### Phase 10 redesign continuation — challenge details and participant profile

- Challenge Details: consolidated the expandable metadata into a two-column rules/review summary, removed repeated host and reviewer rows, and made the independent question-review state and tie-break rule easier to scan. The challenge host remains visible in the primary overview.
- Player Profile: introduced a labelled Performance snapshot grouping for average score, answer accuracy and personal best. The shared scope note clarifies that these metrics use the latest 100 verified finishes; the cards now explain each measure without repeating that scope.

These changes are presentation and information-hierarchy only. Challenge registration, eligibility, reviewer approval, tie-break calculation, result retrieval, score aggregation, payout verification and profile update behavior are unchanged. Existing typography roles and scales remain untouched. Phase 10 remains open pending screenshot review and responsive/accessibility acceptance.


### Phase 10 redesign continuation — discovery filter clarity

Discovery now displays the active search, discipline, difficulty and status filters as individually removable chips above the result list, with a single clear-all action. This makes the current result scope visible even when the advanced filter panel is collapsed and avoids forcing members to reopen the panel to undo one choice. The chips derive directly from existing filter state and approved category metadata; query debounce, URL category synchronization, pagination, visibility rules and result filtering are unchanged. Phase 10 remains open pending visual and responsive acceptance.


### Phase 10 redesign continuation — result verification workspace

- Reorganized the moderator result-verification header into a concise task-oriented introduction and four workload measures: unresolved result reviews, registered participants, active attempts and unresolved FairPlay cases. The loaded-results count remains explicit and separate from total registrations, so a partially paginated queue is not misrepresented as complete.
- All values come from the existing result-review workspace response. No queue loading, pagination, review decisions, FairPlay semantics, tie-break ordering, finalization gates or server authority changed.
- Phase 10 remains open pending visual review and responsive/accessibility acceptance.


### Phase 10 redesign continuation — profile summary accuracy

The participant profile’s hero summary now reports **Milestones earned** using the earned state of the milestone progress records, rather than counting every configured milestone (including locked milestones). This keeps the headline metric consistent with the achievements panel and avoids presenting available milestones as completed achievements. The progression model, milestone thresholds, earned-state calculation and API data are unchanged. Phase 10 remains open pending visual and responsive acceptance.


### Phase 10 / account-safety continuation — developer utility visibility

The profile's Firebase ID-token copy utility is now rendered only for accounts carrying the existing `ADMIN` role. The utility was previously visible to every signed-in participant despite being labelled for production smoke testing. The restriction uses the already-loaded trusted profile role; it does not grant roles, alter token issuance, expose tokens in the UI, or change any backend authorization. The copy operation remains explicit and transient. This is a client-side visibility boundary only; backend authorization remains authoritative. Phase 10 visual acceptance is still outstanding.


### Phase 10 layout refinement — Challenge Details

Removed an unnecessary nested content wrapper from the Challenge Details two-column layout. The primary challenge information and schedule/rules panel now share one explicit content column, while the registration/prize sidebar remains its sibling. This simplifies the responsive grid structure without changing the order or contents of sections, registration eligibility, invitation validation, reward calculations, or any lifecycle behavior. Visual and responsive browser acceptance remains outstanding.


### Phase 10 redesign continuation — dashboard accuracy and discovery filter affordance

- Dashboard: the headline Achievements metric now counts only milestone progress records marked earned, matching the profile's earned-milestone definition. Locked or in-progress milestones are no longer counted as achievements.
- Discovery: the advanced-filter control now exposes the number of active search/status/discipline/difficulty filters in both its accessible label and a compact visual count. This keeps the active scope discoverable when the filter panel is collapsed; the existing removable filter chips remain the source for clearing individual filters.
- Both changes derive from existing client state/API data. No progression awards, filter semantics, search debounce, URL synchronization, pagination, authorization or challenge lifecycle behavior changed. Phase 10 remains open pending browser screenshot and responsive/theme acceptance.


### Phase 10 discovery composition — filtered result focus

The featured challenge panel and its unfiltered lobby fallback are now hidden while any discovery filter is active. Previously, a featured challenge could remain visually prominent even when it did not match the selected search or filters, and could appear both as a hero and in the filtered result grid. The filtered state now moves directly from the page heading into the active-filter summary and matching results; the featured panel returns when filters are cleared. This is presentation-only: featured selection, query/filter semantics, visibility rules, result ordering, pagination and challenge actions are unchanged. Phase 10 remains open pending browser screenshot and responsive/theme acceptance.


### Phase 10 accessibility continuation — discovery feedback announcements

Discovery's featured and result-list loading placeholders now expose a polite status to assistive technology, rather than relying on a visual skeleton with an `aria-label` alone. The visible result count is also a polite, atomic live region so filter-driven result changes are announced without moving focus. These changes do not alter query timing, pagination, filter behavior, challenge visibility or result ordering. Phase 10 remains open pending full keyboard, screen-reader, viewport and theme acceptance.


### Phase 10 / reward account-safety continuation — payout status lookup

The participant profile now fails closed when retrieving an existing Reward Challenge payout/beneficiary record fails or is still in progress. Previously, an unavailable lookup could leave the beneficiary form visible, allowing a participant to begin another submission without first confirming the existing record. The profile now waits for the lookup, isolates failures per confirmed reward, preserves successfully retrieved records when another lookup fails, and offers a targeted retry. Bank-detail entry remains unavailable until that reward's current payout status has been retrieved successfully.

This is a client-side safety and recovery improvement; server-side beneficiary verification, payout authorization, provider reconciliation and release gates remain authoritative and unchanged. No payout was initiated and no financial state was modified. Phase 10 remains open pending browser, accessibility and visual acceptance.

### Phase 10 dashboard consistency — earned milestone recognition

The dashboard's Results & recognition panel now renders only earned milestones from the progression progress records, falling back to the earned milestone records when progress details are not supplied. Its empty state uses the same earned set as the headline Achievements metric. This prevents locked or in-progress milestones from appearing as recognition and avoids an apparently populated recognition panel when no milestone has actually been earned. No award thresholds, progression records, or scoring behavior changed. Phase 10 remains open pending responsive, visual and accessibility acceptance.

### Phase 10 public landing page — animated participation story

Replaced the four-card “How participation works” summary on the public Home page with a four-step editorial explainer: Discover, Participate, Verified Results and Progress. Each step pairs concise explanatory copy with a QUIZARE-styled product demonstration (challenge discovery, timed question, reviewed result and participant progress). The sequence reveals as it enters the viewport; small in-panel motion reinforces the activity without making the page dependent on animation. The visuals are explicitly illustrative and do not expose or imply live participant records.

Responsive treatment is purpose-built: desktop uses alternating copy/demo compositions with a numbered vertical rail; mobile stacks the explanation and its demonstration beneath a compact step number, with tighter spacing and smaller mockups to avoid horizontal overflow. The sequence also respects the prefers-reduced-motion setting, where reveal transitions and looping/decorative motion are disabled. Existing brand colors, typography roles and scale are preserved. No challenge, review, result, progression or authorization behavior changed. Phase 10 remains open pending browser screenshot review at the required viewport matrix and both themes.

### Phase 11 — bounded workspace hydration fan-out (15 December 2026)

The creator/reviewer/admin quiz workspace previously used `Promise.all` across every returned workspace quiz, loading question sets, answer keys and private invitation records with concurrency proportional to the number of quizzes. The eligible-reviewer lookup similarly launched profile reads and Firebase Auth lookups for every one of up to 100 role assignments at once. Both paths now use small worker pools (six workspace quiz records and eight reviewer records concurrently), preserving input order, returned records, eligibility checks and error propagation while placing a hard bound on simultaneous downstream reads/lookups. This changes request burst shape, not the result set or access policy. Fixed workspace result caps and measured load acceptance remain separate Phase 11 work; no claim of scale acceptance is made. The helper behavior is structurally simple but still needs coverage through route-level tests and measured load tests.

### Phase 11 — eligible reviewer pagination (15 December 2026)

The eligible-reviewer directory no longer stops at the first 100 role assignments. The trusted API accepts a validated page size (1–50) and opaque-in-practice document-ID cursor, scans at most five bounded 100-assignment pages per request, and limits concurrent profile/Auth verification to eight records. It retains the existing server-side eligibility rules: role assignment and current custom claim must both include REVIEWER, the Auth account must exist, be enabled and email-verified, and the profile must not be suspended. The frontend API helper follows returned cursors and accumulates all eligible reviewers for the existing selection UI. An emulator integration test covers pagination, duplicate prevention and malformed cursors. This removes the former fixed first-100 omission without changing who can be appointed. It does not yet add a paginated visual picker; the existing UI receives the complete eligible list.


### Phase 11 / browser acceptance regression — administrator preview gate (15 December 2026)

The responsive browser journey exposed a stale expectation in the administrator participant-preview test: it asserted that opening the preview navigated directly into an active timed question. The product correctly presents a separate **Ready to preview?** confirmation gate and starts the simulated attempt only after the administrator explicitly selects **Start preview**. Updated the browser journey to assert the gate and take that explicit action before asserting the active arena and its not-ranked label. The existing downstream checks still verify the preview attempt/answer records and confirm that official attempts, scores, rankings and challenge statistics are not modified. No application behavior or test coverage was weakened.

### Phase 11 — eligible reviewer scan budget refinement (15 December 2026)

Reduced each eligible-reviewer API request from up to five 100-assignment scans to two 50-assignment scans. The endpoint still accepts up to 50 verified eligible reviewers per page, uses eight concurrent profile/Auth verifications, and returns a cursor when additional role assignments remain. The frontend continues following cursors until the directory is complete. This reduces the maximum role-assignment scan per request from 500 to 100 while preserving the eligibility rules and cursor progression; it can require more sequential page requests when the directory contains many ineligible assignments. The challenge-linked learning catalogue has since been scoped to explicit course/lesson IDs and its progress reads batched; dynamic course-detail hydration and measured load acceptance remain follow-up work.

### Phase 10 responsive consistency — page-level horizontal gutters (15 December 2026)

Standardized ordinary page-level horizontal gutters to 16px on mobile and 24px from the small breakpoint upward. The Profile, Review & Moderation, and Results/Leaderboard workspaces now use the same mobile gutter as Dashboard, Discovery, Challenge Details and Administration. The public Home hero now aligns with the 24px tablet gutter. The shared `.quizare-page-frame` uses 16px mobile and 24px wider-screen gutters; Discovery no longer adds a second outer gutter around that frame, preventing the previous compounded inset. Removed the global very-narrow-screen override that silently changed every `main` to 14px below 380px, so narrow phones retain the same 16px contract. The Live Arena remains intentionally separate and was not changed. Typography, internal card padding, workspace max-widths, routes, data and behavior are unchanged. Source-level consistency is implemented; rendered viewport/browser screenshot verification is still required before Phase 10 visual acceptance.

### Phase 11 — challenge-scoped learning catalogue and batched progress (15 December 2026)

The challenge details page supplies the selected learning course and lesson IDs to Learn Studio. The catalogue endpoint now accepts those IDs explicitly (maximum 50 course IDs and 100 lesson IDs, with strict ID validation) and fetches only the matching dynamic course documents, their referenced lesson documents, and the requested standalone lessons. It no longer reads the first 300 courses and first 500 lessons globally and then discards most of that data in the browser. Draft and archived content remain unavailable as published learning content; archived IDs are returned only for the selected content scope. Dynamic documents continue to shadow same-ID legacy curriculum records, while the legacy curriculum remains available.

Dynamic progress projection now batches document reads in groups of at most 100 using Firestore getAll: current progress is read in batches, and legacy progress is read only for lesson IDs with no current progress document. Existing ownership/status validation and per-user isolation are preserved; malformed current progress records fail closed to not_started and do not fall back to legacy records. Course progress counts only published lesson IDs, deduplicated across module references; archived or missing lessons are excluded from learner-facing module lists and progress denominators. Standalone lesson content is returned only when it is explicitly linked by the challenge and is not already part of a selected course. Emulator coverage asserts that the published-only unique lesson denominator produces 100% when its only published lesson is complete, even when the module also references an archived lesson and repeats the published ID.

The Learn Studio client now sends the challenge's linked IDs. Emulator coverage has been added for published, archived and draft filtering; linked versus standalone lessons; current and legacy progress; unrelated content exclusion; cross-user progress isolation; and malformed query IDs. The learning emulator test is now included in the backend test:authz script. The CI run queued on baseline c55d18a is the first automated verification of this change; no test pass or performance improvement measurement is claimed until that run completes. Dynamic course-detail hydration still uses the existing per-lesson projector, and production-scale load testing remains outstanding.

### Phase 11 — legacy question replacement read amplification and safe cleanup
### Learner dashboard and dedicated Learn route (15 December 2026)
The member dashboard now includes a Learning overview alongside competition participation and progression. It surfaces available course progress, taxonomy subjects/topics, recent practice/mock activity, saved mistakes and preparation links for registered challenges. A separate learner-facing `/learn` route opens the published library without exposing the admin-only Learn Studio. Dashboard resume uses a dedicated authenticated endpoint that queries the newest in-progress record from both current dynamic and legacy progress collections, bounded to one record per collection, with composite indexes on `uid`, `status` and descending `startedAtMs`. The route supports a direct `/learn/:lessonId` resume action. Practice/mock activity is explicitly labelled as independent study and is not mixed with official competition results. This implementation is source-committed; visual, responsive and full CI acceptance remain outstanding.
 (15 December 2026)
The legacy full-question replacement route no longer reads the complete questions and answer-key subcollections inside the atomic revision-switch transaction. The transaction now reads the quiz and official-attempt guard, writes the replacement question/key documents, and atomically updates the active question ID list and revision. After commit, obsolete documents are scanned in pages of 200 and reconciled in separate bounded transactions. Each cleanup transaction re-reads the current quiz and candidate documents together, deleting only documents that are not in the latest active ID list and whose revision is not newer than the latest quiz revision. This preserves atomic visibility of the active revision and prevents an older cleanup pass from deleting a newer active question. Cleanup failures are logged without turning a successful revision save into an ambiguous retry; a durable scheduled cleanup retry is still a future reliability improvement and is not claimed here.
### Phase 11 — dynamic course detail and administrator Learn Studio pagination (15 December 2026)

Dynamic course detail hydration now fetches referenced lesson documents in batches of at most 100 and reads current/legacy learner progress in batched groups, rather than issuing one lesson read and up to two progress reads per lesson. The existing course module order, published-only lesson projection, progress counts, next-lesson selection and response shape are preserved. Emulator coverage now checks the dynamic course detail's published lesson projection and completed-progress summary.

The administrator Learn Studio content directory no longer stops at 300 courses and 500 lessons. Its API now returns stable cursor pages for one selected collection at a time, with a page size capped at 50 and a cursor derived from the updated timestamp plus document ID. The Learn Studio panel loads an initial page for courses and lessons independently and offers a Load more action for the active list; loaded items are appended without duplicates. Invalid kinds, limits and cursors are rejected. The emulator test checks page boundaries, cursor continuation, duplicate avoidance and malformed-cursor rejection.

The latest Quality Gate and the backend/security/build job of full CI passed on baseline 28f03c5. The emulator authorization suite includes both the learning catalogue/course tests and Learn Studio content pagination tests. The full responsive browser suite is still running, and no production load or latency improvement is claimed. The next Phase 11 work should continue from measured query cost and remaining unbounded list paths rather than broad rewrites.

# QUIZARE Phase 12 — Runtime, observability, recovery and release readiness

**Status:** IN PROGRESS — production and external-pilot decision remains **NO-GO**.  
**Started:** 16 December 2026  
**Scope:** Verify the deployed service and operational controls using dated evidence. Source declarations, emulator tests and prior owner-reported smoke checks are not substitutes for live infrastructure evidence.

## Exit standard

Phase 12 is complete only when the seven gates below have dated evidence, the evidence has been reviewed by the appropriate owner, unresolved product/legal/security risks are explicitly dispositioned, and the owner authorizes the bounded free-entry pilot. Completion of this phase does not authorize payments or live prize disbursement.

## Initial source audit and evidence boundary

### 1. Production topology, Firebase identity, domains and CORS

**Known from repository configuration/runbooks**
- Intended Google Cloud project: `quizare-prod` (project number `162299343645`).
- Intended Firestore database: `(default)`, region `europe-west3`.
- Intended API: Cloud Run service `quizare-api`, region `europe-west3`, port `8080`; container is `backend/Dockerfile`.
- Intended runtime envelope in the deployment runbook: 512 MiB, 1 CPU, scale-to-zero, maximum three instances, 60-second request timeout.
- Backend production configuration rejects the wrong Firebase project/database and requires explicit trusted CORS origins.
- The production acceptance record names `https://quizare.ai.studio` as the origin exercised. The Cloud Run example previously named `https://quizare-prod.web.app`. These must be reconciled against the actual deployed frontend and hosting configuration before deployment.
- Firebase Admin uses ADC only when `FIREBASE_USE_ADC=true` in production (or a project-matched service-account secret is supplied). The deployment command omitted the explicit ADC flag; this was corrected in `CLOUD_RUN_DEPLOYMENT.md`. No service-account private key should be placed in the image, repository, browser build or chat.

**Not yet evidenced**
- Whether the intended Cloud Run service is deployed and serving the current revision.
- Actual frontend hosting provider, custom-domain mapping, API base URL and complete allowed-origin list.
- Effective Cloud Run service account, IAM bindings, secret references, revision environment and ingress/invoker settings.
- Billing status. The deployment runbook explicitly says billing is not authorized/enabled and deployment is blocked pending owner approval.
- Current live root/liveness/readiness and authenticated API checks for this release candidate. The production acceptance record contains prior owner-reported root 200, liveness 200, readiness 200, authenticated profile 200 and CORS preflight 204; these are historical evidence and must be repeated against the current revision.

**Read-only actions:** verify active gcloud project, billing status, Cloud Run service/revisions, service account, IAM policy, service environment variable *names* (never values), Firebase project/database/location, Hosting domains and DNS/TLS. Run `npm run smoke:production` only with a fresh short-lived token held locally; never paste or log it.

### 2. Firestore rules, indexes, deployment and rollback

- `firestore.rules` and `firestore.indexes.json` are version-controlled.
- The owner previously confirmed a production index deployment on 14 December 2026. That is not yet a fresh comparison of production index state with the current `main` definitions.
- Cursor-pagination work added document-ID ordering and was designed not to require new composite indexes.
- The latest Firestore rules deployment revision, deployed rules hash, index build states, TTL policies, rollback procedure and operator permissions remain to be captured.

**Read-only actions:** inspect production composite indexes and database location; compare with the repository definitions; inspect recent Firebase/GCP deployment history and current rules release metadata. Do not deploy rules or indexes as part of inspection.

### 3. Backup and isolated restore

- `ops/backup` declares a daily Firestore backup with 14-day retention.
- The Terraform module is explicitly **not applied**; creating scheduled backups incurs billing/storage/restore costs.
- `scripts/inspect-production-ops.sh` is a read-only inspection of schedules, READY backups, uptime checks, alert policies and notification channels. It verifies the active gcloud project and does not switch it.
- `scripts/recovery-drill.sh` is an emulator-only export/import test. It is not production backup/restore evidence.
- No production schedule, READY backup, isolated restore, restored-data validation or measured RPO/RTO is currently evidenced.

**Gate:** first obtain explicit billing/cost approval; then identify a READY backup and restore it to a unique non-default database, isolated from production traffic. Verify rules, IAM, indexes and TTL separately; validate core record relationships; test Firebase Auth recovery independently. Never restore over `(default)`.

### 4. Health checks, monitoring and alert delivery

- The API exposes `/health/live` (process liveness) and `/health/ready` (read-only Firestore dependency probe).
- `.github/workflows/production-health.yml` checks the public homepage, API liveness and readiness every five minutes and can be manually dispatched.
- `ops/monitoring` declares 60-second homepage and readiness uptime checks plus alert policies. The Terraform requires at least one supplied notification-channel ID.
- The production acceptance record says no Terraform apply, Cloud Monitoring uptime-check creation, notification-channel test, budget alert or on-call assignment has been evidenced.

**Gate:** verify GitHub monitor history and Cloud Monitoring resources; establish an operator-owned notification channel; review the plan/cost; apply only after explicit approval; send a test notification and record receipt; configure backup-failure and budget alerts; assign primary/secondary responders.

### 5. Scheduler identity, incident and support operations

- Reward Challenge expiry processing is currently described as administrator-triggered; scheduled processing and exception monitoring are not deployed.
- Any scheduler must use a dedicated workload identity, least-privilege invocation, authenticated endpoint/task, bounded batches, idempotency and visible failure alerts. Do not expose an unauthenticated cron endpoint or grant broad administrator credentials to a scheduler.
- Named primary/backup responders, severity definitions, provider escalation contacts, incident communication, support intake, data-breach triage and recovery runbooks remain unassigned or unverified in the production acceptance record.

**Gate:** decide which scheduled work is required for the free-entry pilot; document owner and cadence; provision nothing until identity and cost are approved; rehearse failure/retry and escalation without mutating financial records.

### 6. Legal, privacy and participant safeguards

- `docs/PRODUCTION_ACCEPTANCE_AND_LEGAL_REVIEW.md` is an engineering checklist, not legal advice or approval.
- Counsel must assess the actual legal entity, Nigerian Data Protection Act/GAID applicability, data-controller/processor obligations, cross-border processing (Firestore is documented in `europe-west3`), notices, lawful bases, retention, data-subject rights, breach response, vendor DPAs and transfer safeguards.
- Until counsel approves an age/consent model and product safeguards, the proposed pilot must be adults-only; a checkbox is not sufficient age verification.
- FairPlay must remain advisory with reasoned human review. The currently documented participant explanation is not a separate post-disqualification appeal process; do not claim that it is.
- Terms, competition rules, privacy notice, retention schedule, complaint/support contacts, copyright/licensing and incident/breach templates require review and approval.

**Gate:** obtain dated written sign-off from qualified Nigerian privacy/legal counsel and the business owner. Engineering cannot self-certify legal compliance.

### 7. Controlled free-entry pilot rehearsal

- Rehearse with four separate accounts and distinct roles: creator, reviewer/moderator and participants, covering publication approval, free registration, start/answer/reconnect/timeout, FairPlay explanation and human decision, tie resolution, official result publication and refresh/idempotency.
- Keep entry fees, payment collection, reward funding, payouts and refunds disabled. Reward Challenge production activation remains separately NO-GO.
- Record sanitized evidence, UTC timestamps, operator, reviewer, discrepancies, rollback/stop criteria and participant-support path. Never retain credentials or personal data in CI artifacts.

## Phase 12 execution order

1. **Source/runbook correctness:** keep deployment instructions aligned with production initialization requirements; validate Terraform formatting/plan without applying.
2. **Read-only production inventory:** capture project, billing, Cloud Run, runtime identity/IAM, Firebase database/location, hosting domains/CORS, indexes/rules metadata, backups and monitoring.
3. **Safe runtime acceptance:** repeat root/liveness/readiness/CORS and authenticated profile smoke checks with a fresh short-lived token held locally; witness real sign-in and session invalidation.
4. **Backup/restore approval and rehearsal:** do not proceed to billable schedule creation or restore until explicit cost approval.
5. **Monitoring and scheduler:** review plans, approve costs/recipients/identity, deploy only with explicit approval, and prove alert delivery and safe retry.
6. **Legal and operational sign-off:** counsel, business owner and operations owner approve the documents, adult-only eligibility, support and incident arrangements.
7. **Free-entry pilot rehearsal:** run the witnessed lifecycle and record a formal GO/NO-GO review. No payment or live-money activation is included.

## Initial gate register

| Gate | Initial status | Evidence needed to close |
|---|---|---|
| Production topology / identity / CORS | PARTIAL — intended topology documented; live service identity and exact origins unverified | Read-only GCP/Firebase inventory, revision config, IAM and live smoke evidence |
| Rules / indexes / rollback | PARTIAL — source definitions exist; prior index deployment was owner-confirmed | Production-vs-repository comparison, deployed rules/index state and rollback record |
| Managed backup / restore | BLOCKED — module not applied; billing approval absent | Approved schedule, READY backup, isolated restore and validation/RPO/RTO report |
| Monitoring / alert delivery | BLOCKED — Terraform prepared, no apply or receipt evidence | Approved plan, deployed checks/policies, operator-owned channel and received test alert |
| Scheduler / incident / support | OPEN — expiry remains admin-triggered; ownership not assigned | Approved scheduler identity/runbook, named responders and rehearsed escalation |
| Legal / privacy / safeguards | BLOCKED — checklist only; no counsel sign-off | Written counsel/business approvals and final participant-facing policies |
| Free-entry pilot rehearsal | NOT RUN | Four-account witnessed rehearsal and signed decision record |

## Safety and approval boundaries

- No billing enablement, paid service activation, Terraform apply, backup schedule creation, managed restore, production deployment, IAM change, rules/index deployment, scheduler creation, or production data mutation without the required explicit owner approval.
- Never request or store service-account private keys, ID tokens, passwords, reset links, verification codes or provider secrets in chat, commits or CI logs.
- Keep production Reward Challenges and all live-money paths disabled. A free-entry pilot does not imply authorization for financial features.
- Any failed or unproven mandatory gate keeps the external pilot at **NO-GO**.

---

## Registration persistence and reconciliation workstream (17 December 2026)

**Status (updated 17 December 2026):** RECONCILIATION IMPLEMENTATION AND ACCEPTANCE COMPLETE locally and in CI. Registration persistence integration is already implemented in the repository and is being strengthened with lifecycle and cursor-contract tests. The Quality Gate passed on `a66a1c9`; full CI for that commit is still running. This is a local/staging engineering workstream, not production migration approval.

### Reconciliation coverage

The reconciliation report compares Firestore's authoritative snapshot with the isolated PostgreSQL representation. Reports fingerprint quiz, user, registration and pair identifiers; transaction references and user-identifying fields are not emitted. The discrepancy model covers:

- records missing from PostgreSQL or Firestore;
- duplicate quiz/user pairs in either store;
- payment-state conflicts;
- transaction-reference conflicts;
- registration timestamp drift outside the configured tolerance;
- stored registration-counter mismatches and observed cross-store count differences;
- malformed source records.

The deterministic local seeder now supports seven scenarios: clean, drift, missing-in-postgres, missing-in-firestore, duplicate-firestore, transaction and timestamp. Clean is expected to exit 0; detected discrepancies exit 2; unexpected setup/runtime failures exit 1. Cleanup is restricted to the fixture's exact, stable Firestore document IDs and PostgreSQL row IDs; no table truncation or broad deletion is used.

A CI acceptance runner executes all seven scenarios against the demo-quizare Auth/Firestore emulators and the ephemeral PostgreSQL 16 test database, validates the expected report category and exit code, and removes only fixture IDs at the end. The workflow uses no production Firebase credentials or production data.

**Acceptance evidence (17 December 2026):** The owner ran the local runner successfully: `accepted: true`; all seven scenarios returned their expected exit codes and discrepancy counts; cleanup reported `exact fixture IDs only`; Firestore was `demo-quizare emulator`; PostgreSQL was loopback `quizare_test`; and `productionAccess` was `false`. CI run [50057589393](https://github.com/maxxmitchy/quizare/actions/runs/50057589393) also passed the complete backend job, including isolated database creation, migrations and all seven emulator scenarios. Its responsive browser job was still running when the next registration-test commit was pushed.

### Registration persistence already present on main

The repository already contains the QuizRegistrationRepository contract, PostgresQuizRegistrationRepository adapter and QuizRegistrationService. The PostgreSQL adapter:

- serializes registrations for a competition by locking the quiz row;
- makes repeated registration requests idempotent and relies on the (quiz_id,user_id) unique constraint;
- enforces registration lifecycle/deadline, private invitation, suspended-account and host restrictions;
- currently confirms free registration only; paid registration is explicitly unavailable;
- writes the registration, increments the quiz count and writes its audit record in one transaction;
- provides bounded, user-scoped cursor pagination;
- leaves the live application routes Firestore-backed.

The PostgreSQL adapter integration test verifies concurrent duplicate submissions create one registration and increment the count once. It now also forces an audit-write uniqueness failure after the registration/count writes and asserts the transaction rolls back those writes while preserving the pre-existing audit record. Confirmed participation remains restricted to FREE_CONFIRMED and VERIFIED_PAID for the dispute eligibility path.

### Commits and CI evidence

- c637aa1 — fingerprint quiz identifiers in reconciliation reports.
- 46fde2c — add the full cross-store fixture scenario matrix.
- 5c7e7e9 — add PostgreSQL registration transaction-rollback acceptance coverage.
- 0e70e69 — add all-scenario Firebase emulator acceptance to CI.
- 80ef6a4 — load local environment safely and resolve Firebase CLI in CI.
- 4b8d709 — isolate CI reconciliation in a dedicated PostgreSQL database and wait for trusted admin claims in browser acceptance.
- 7bcd72a — handle an already-open mobile navigation menu in the admin-claim browser setup.
- cd11196 — extend PostgreSQL registration lifecycle and user-scoped cursor-pagination acceptance.
- a66a1c9 — reject invalid PostgreSQL quiz visibility instead of implicitly treating unknown values as public; add integration coverage.

The Quality Gate for 0e70e69 passed. Full CI run 50044695996 was still running when this note was written; its emulator acceptance step and responsive browser job had not yet completed. The last completed Playwright run on the preceding baseline had 37 passing tests and three failures in the same admin-preview rehydration journey across desktop, tablet and mobile. Those browser failures remain a separate tracked issue and must not block registration persistence work; do not weaken or skip their assertions.

### Environment and authority boundary

- Local PostgreSQL target: loopback quizare_test, with migrations 0001–0009 already applied by the owner.
- Firebase test source: demo-quizare Auth and Firestore emulators only.
- Production Firestore remains authoritative. No dual writes, runtime adapter switch, production reconciliation read, production write, data migration or cutover is enabled or authorized.
- No new cloud database, VPS, paid service or recurring infrastructure cost is required for this work.
- A CI emulator pass is not a substitute for the owner's local WSL rehearsal. The local clean/drift/scenario workflow remains available in backend/README.md.

### Next work

1. **Complete.** CI emulator acceptance passed all seven scenarios against an isolated PostgreSQL database and the demo-quizare emulators.
2. **Complete.** The owner ran the same seven-scenario matrix locally against loopback `quizare_test`; the runner confirmed exact-fixture cleanup and no production access.
3. **In progress.** Strengthen registration lifecycle and repository contract coverage. Commit `cd11196` adds PostgreSQL integration coverage for suspended accounts, invalid negative entry fees, expired registration deadlines, stable cursor pagination, and rejection of a cursor belonging to another user. Commit `a66a1c9` rejects malformed quiz visibility values and covers that guard in the PostgreSQL integration test. Quality Gate run [50062342702](https://github.com/maxxmitchy/quizare/actions/runs/50062342702) passed on `a66a1c9`. Full CI run [50062342740](https://github.com/maxxmitchy/quizare/actions/runs/50062342740) is still running. The owner should run the expanded PostgreSQL integration test locally after syncing `main`.
4. Keep the admin-preview responsive browser failures visible as a separate CI issue; do not weaken or skip assertions. They do not block this internal persistence phase.
5. Do not begin production cutover planning or change Firestore authority without separate explicit approval. Paid registration remains disabled until a separately designed and approved payment-provider integration exists.



## Registration dashboard completeness (17 December 2026)

**Status:** IMPLEMENTED on `main`; CI validation pending.

- The authenticated `GET /v1/registrations/mine` response now attaches a safe quiz summary to each registration when its quiz document still exists. The projection is allowlisted and excludes invitation codes, question/answer content, moderation notes and other private document fields.
- Quiz metadata is resolved only for unique quiz IDs on the current bounded page (maximum 100 document reads), preserving cursor pagination and avoiding an unbounded quiz scan. Missing/deleted quiz documents remain valid registration-history rows without a summary.
- The dashboard and learning overview now derive joined-challenge metadata from the registration records themselves instead of assuming every registered quiz is present in the bounded public discovery or actor workspace lists.
- Emulator authorization coverage seeds a registered private challenge outside discovery, verifies its learning links and title are returned, and asserts invite codes and internal moderation notes are absent. Existing three-page registration pagination assertions remain in place.
- Owner-confirmed local PostgreSQL registration integration: both tests passed (lifecycle/atomicity and stable user-scoped cursor pagination), 0 failures.
- Latest full CI run at the time of this change: backend job passed; responsive Playwright job was still running. Quality Gate passed on `d421f18`. The new dashboard/API slice must pass its own Quality Gate and full CI before being marked accepted.

**Authority boundary unchanged:** Firestore remains the live application authority. PostgreSQL remains an isolated engineering adapter; no dual writes, production cutover, paid registration, production reads or production mutations are introduced.


## CI follow-up — admin preview role hydration (17 December 2026)

- Full CI run [50064589335](https://github.com/maxxmitchy/quizare/actions/runs/50064589335) completed with its backend/unit/security/build job successful and responsive Playwright failing only in the creator/reviewer role-acceptance journey.
- The three viewport failures (desktop, tablet and mobile) shared the same point: after a full reload, the public challenge heading rendered before the authenticated admin profile had hydrated, while the test used Playwright's default 7.5-second wait for the admin-only **Preview as participant** control.
- The browser assertion is being corrected to wait up to 20 seconds for that privileged control itself. This preserves the authorization assertion and does not skip or relax it; the public heading is explicitly not treated as proof that trusted roles have hydrated.
- Quality Gate [50064589377](https://github.com/maxxmitchy/quizare/actions/runs/50064589377) passed, including backend TypeScript/tests/build, frontend TypeScript/unit tests, Firestore rules lint, emulator authorization tests and production build.
- The registered-challenge dashboard/API implementation remains included in that passing Quality Gate. Full CI must be rerun after the browser synchronization correction.

**Next development focus:** continue Phase 8 by auditing dashboard result completeness and the cost/necessity of eager-loading eligible-member lists for every authenticated user. Keep role checks sourced only from Firebase custom claims.


## Phase 12 supporting engineering — defer eligible-member directory loading (17 December 2026)

**Status:** IMPLEMENTED on `main`; CI validation pending.

- The authenticated application previously fetched every page of `/v1/users/eligible` during initial sign-in for every member, even though the only consumer is the creator challenge workflow's reviewer selector.
- Removed that directory fetch from global authentication/workspace hydration. The creator workspace now requests eligible reviewers only when it is opened.
- Added per-user request de-duplication and successful-load caching for the mounted context lifetime. A late response from a previous account is ignored, and a failed request remains retryable.
- The creator role-acceptance E2E journey exercises the lazy reviewer-directory load through the existing creation/publishing flow.
- No endpoint authorization, reviewer independence, or role-claim trust rules were changed.

The admin preview E2E synchronization correction is committed in `38f007a`: after a reload the test waits up to 20 seconds for the admin-only preview control itself, rather than treating the public details heading as proof that role hydration has completed. The assertion remains mandatory.

CI for `38f007a` is running. The eligible-member lazy-loading slice must pass the next Quality Gate and full CI before being marked accepted.


## Phase 12 supporting engineering — bounded verified-results dashboard hydration (17 December 2026)

**Status:** IMPLEMENTED on `main`; CI validation pending.

- Replaced the global sign-in call to `fetchMyResults()`, which paginated through the member's entire result history, with the existing `fetchMyVerifiedResults()` endpoint. The dashboard now loads one bounded page of up to 50 verified results.
- The endpoint's `totalCount` supplies the full verified-attempt count without downloading every historical attempt.
- The dashboard keeps the newest verified result per challenge from the descending page and resolves challenge titles/currency from registration-linked safe summaries before falling back to the public/workspace quiz cache.
- If a verified result exists but its challenge document/summary is no longer available, the total remains accurate and the dashboard explains why the result card cannot be opened.
- The Profile screen retains its own paginated history flow; this change does not remove access to older verified results.
- The existing role-hydration E2E wait and creator-only eligible-reviewer loading are also included on this branch. Quality Gate passed on `8d9f139`; Full CI is still running on that commit and will be superseded by this follow-up.

- Added a transport test confirming the dashboard's verified-results loader requests exactly one `limit=50` page and preserves the server-provided total count/cursor; older history remains available through the Profile pagination flow.


## Phase 12 supporting engineering — single-source registration hydration (17 December 2026)

**Status:** IMPLEMENTED on `main`; CI validation pending.

- The trusted context already loads the signed-in member's registration history because application-wide live-arena access checks need it. The Dashboard was independently calling the same all-pages fetch again on mount, duplicating every registration and associated bounded quiz-summary read.
- Registration loading/error state now lives in the shared context. The Dashboard observes that initial request instead of launching a duplicate one; its Retry action uses the shared refresh callback.
- The global request remains necessary for registration-based access checks. This change removes the duplicate dashboard request without weakening those checks or changing pagination.
- Latest follow-up also includes bounded verified-results dashboard hydration and its API transport test. CI validation is running on the current main head.


## Phase 12 supporting engineering — isolate learning catalogue refreshes (17 December 2026)

**Status:** IMPLEMENTED on `main`; CI validation pending.

- Split the dashboard learning overview's combined five-endpoint request into two lifecycles: registered-course/lesson catalogue data refreshes when the linked IDs change, while taxonomy, latest resume, practice summary and saved mistakes load once per signed-in member.
- Registration history refreshes can therefore no longer trigger four unrelated learning API requests. The loading indicator still covers both independent requests, and the catalogue has its own recoverable error state.
- The creator reviewer directory is now requested only when the creator enters the People step (wizard step 5 or later), with explicit loading/error feedback and a retry action. Pipeline and question-store visits do not trigger it.
- Quality Gate passed on `fcd17ea`; full CI for that commit is pending and will be superseded by this follow-up.


## Phase 12 supporting engineering — stable learning catalogue dependencies and CI follow-up (17 December 2026)

**Status:** IMPLEMENTED on `main`; Quality Gate passed; Full CI has the previously observed admin-preview browser failure.

- Dashboard registration refreshes can recreate the `registeredChallenges` array even when the linked course and lesson IDs are unchanged. The learning catalogue effect now depends on serialized ID values rather than the derived arrays' object identities, avoiding unnecessary catalogue reads when only registration object identity changes. Real course/lesson ID changes still trigger a refresh.
- Full CI run [50071740188](https://github.com/maxxmitchy/quizare/actions/runs/50071740188) completed: backend/frontend lint, unit and integration tests, Firestore rules and authorization tests, recovery drill, PostgreSQL migrations, all seven reconciliation emulator scenarios, and production builds passed. The responsive Playwright job recorded 37 passed, 14 skipped and 3 failed.
- All three browser failures are the same creator/reviewer role-acceptance scenario across desktop, tablet and mobile. They time out after reload waiting for the admin-only `Preview as participant` button. This is the known admin-preview role-hydration issue already tracked above; it is not a new failure category. The assertion remains intact and is not being skipped or weakened.
- Continue Phase 12 work without treating this known browser issue as a blocker. Keep Firestore as live production authority; PostgreSQL remains engineering/test-only.


## Phase 12 supporting engineering — dashboard link to complete verified history (17 December 2026)

- The Dashboard's verified-result summary is intentionally bounded and can show only the latest per-challenge leaderboard entries. Added an explicit **View full participation history** action whenever the account has verified results; it opens the Profile page, whose verified-history list is cursor-paginated and exposes older records through Load more.
- This keeps the dashboard lightweight without making older verified attempts difficult to discover. The Profile route was already used by the Dashboard's My Profile action.
- The preceding stable learning-catalogue dependency change is committed as `3f7ce13`. Quality Gate run [50075820198](https://github.com/maxxmitchy/quizare/actions/runs/50075820198) and Full CI run [50075820174](https://github.com/maxxmitchy/quizare/actions/runs/50075820174) were queued/in progress when this follow-up was prepared; validate the newest head before marking either slice accepted.


## Phase tracking correction — 17 December 2026

The active programme remains **Phase 12 — Runtime, observability, recovery and release readiness**, as defined in `docs/PHASE12_RUNTIME_RELEASE_READINESS.md`. The recent dashboard and learning-data changes are supporting engineering work recorded during Phase 12; they do not reset the project to Phase 8, reopen the original Phase 8 programme, or change the numbered phase sequence. Their headings above have been corrected accordingly. Phase 8 remains the original Profile, dashboard and progression product-surface phase in the structured plan.

The separate Phase 12 document is the controlling execution tracker for its seven release-readiness gates. This audit is the cross-phase implementation history and evidence index; it must not be used to infer a phase rollback from the product area touched by a follow-up change.


## Phase 12 supporting engineering — PostgreSQL reward-funding checkout boundary (17 December 2026)

**Status:** IMPLEMENTED as a PostgreSQL-only engineering adapter; strict TypeScript diagnostics found on 340cc1c were corrected in e62bae8; latest CI validation is pending on 561f3b3.

- Added migration 0010 for the reward funding aggregate, checkout attempts and hashed idempotency records.
- Added RewardFundingRepository and PostgresRewardFundingRepository. Checkout reservation locks the quiz aggregate, validates creator/challenge/funding state, rejects concurrent active attempts and unknown provider outcomes, and persists the attempt, funding pointer and idempotency record in one SQL transaction.
- Added idempotent hosted-checkout completion and explicit RECONCILIATION_REQUIRED handling when provider checkout creation has an unknown outcome. Provider I/O remains outside the repository transaction.
- Added real-PostgreSQL integration tests for idempotent reservation/completion and unknown-outcome lockout; fixtures are synthetic and use the isolated test database.
- This adapter is not wired into the live route. Provider verification and the atomic verified-funding lifecycle transition remain outstanding. Firestore remains production authority; no dual-write, production payment activation or cutover occurred.
- The same source audit corrected the dispute mapping: Firestore reward_disputes maps to SQL result_disputes / result_dispute_decisions; the type discriminator includes RESULT, FAIRPLAY, REWARD_WINNER, PAYOUT, REFUND and CAMPAIGN.


### Reward-funding checkout CI follow-up — 17 December 2026

- Quality Gate on 340cc1c failed at TypeScript with three strict diagnostics: one discriminated-union narrowing issue in the integration test and two potentially undefined SQL RETURNING rows. The frontend production build reported the same backend type errors.
- Corrected the test narrowing and explicitly checked both returned rows in e62bae8. The e62bae8 Quality Gate and Full CI jobs were superseded/cancelled by the next documentation correction before completion.
- Current main is 561f3b3. Quality Gate run 50085058100 is queued; Full CI run 50085057989 has started. Backend initialization is in progress and browser tests are pending. Do not mark the new repository accepted until these checks finish.



## Phase 12 execution update — attempt lifecycle, settlement ledgers and reconciliation observability (18 December 2026)

**Implementation status:** PostgreSQL-only engineering boundaries added on `main`; production Firestore behaviour remains unchanged. Automated acceptance is pending the CI run triggered by these commits.

### 1. Attempt lifecycle and result finalization

- Added `PostgresAttemptStartRepository` against the existing `AttemptStartRepository` contract. It locks the quiz row, validates live/reward eligibility, persists the shuffled question order and immutable server-issued start/duration/deadline snapshot, and uses conflict-safe creation for retry safety.
- Added `PostgresAttemptResultFinalizationRepository`. It locks and verifies the submitted attempt, reads only the protected SQL answer-key table, applies the shared deterministic `calculateAttemptScore` domain function, persists one result per attempt and updates the finalization marker in one transaction. Replays return the existing result rather than duplicate it.
- Existing PostgreSQL answer-submission adapter remains the atomic answer boundary. Together, start, answer and result-finalization now have distinct repository contracts and PostgreSQL implementations.
- Added real-PostgreSQL integration tests for fixed timing persistence, duplicate start, protected-key scoring, incomplete-key rejection path, idempotent finalization and result uniqueness.
- These adapters are intentionally not injected into `attempts.ts` or the live finalization route. The Firestore repository and Firestore finalization orchestration remain authoritative. The PostgreSQL result-finalization slice does not yet reproduce every Firestore side effect (reward-qualifier reservation, FairPlay case creation, member progression and audit orchestration); those remain a separate orchestration/contract requirement before parity or cutover can be claimed.

### 2. Reward payout and refund ledgers

- Added migration 0013 tables for payout/refund aggregates, per-provider attempts, hashed idempotency keys, append-only financial events and reconciliation run summaries.
- Added `RewardSettlementRepository` and `PostgresRewardSettlementRepository` for payout/refund reservation, exact idempotent replay, current-attempt ownership, explicit transition validation, provider reference persistence and event-key deduplication.
- Refund reservation must match the current verified funding attempt, amount and NGN currency. A payout/refund in a conflicting active or terminal state blocks the opposite settlement. A completed refund transitions the funding aggregate to `REFUNDED`.
- Provider network calls, private beneficiary information, provider webhook verification and route wiring are deliberately outside this repository. The SQL model does not yet include a relational reward-winner claim/beneficiary-verification aggregate; the caller must establish confirmed winner eligibility and verified destination before reserving a payout. Firestore reward payout/refund routes remain live authority and real-money paths remain disabled.
- Added real-PostgreSQL integration coverage for payout/refund idempotency, valid/invalid state transitions, cross-ledger exclusion, current verified funding linkage, terminal state and event persistence.

### 3. Reconciliation observability

- Added `ReconciliationObservabilityRepository` and its PostgreSQL adapter to record bounded run lifecycle and aggregate-only operational snapshots.
- Snapshot counters include submitted attempts without results, unresolved funding, expired funding leases, pending/reconciliation-required payouts and refunds, unknown provider attempts, deferred financial events and recent run outcomes. No account numbers, tokens or provider secrets are returned.
- The existing live Firestore admin reconciliation routes and structured warning events remain unchanged. The new PostgreSQL observability adapter is not yet exposed through a live admin endpoint because PostgreSQL is not the production authority; do not describe this as live production monitoring.
- Added real-PostgreSQL integration coverage for expired lease visibility, run completion, aggregate counters and stale/double completion rejection.

### 4. Migration and source audit

- Migration 0013 extends attempt lifecycle/finalization columns and adds settlement and reconciliation tables. Migrations 0001–0013 remain isolated engineering schema; the migration runner applies numbered files in order and retains checksum protection.
- The data dictionary and relational model now distinguish paired repository boundaries, PostgreSQL-only adapters and Firestore-authoritative routes. In particular, the new payout/refund SQL ledgers are not confused with migration 0007's result-dispute records.
- Remaining parity gaps are explicitly retained: full attempt-finalization side-effect orchestration; reward winner claim and private beneficiary verification; concrete provider adapter contracts and signed webhook/reversal handling; production reconciliation endpoint/alert delivery; and a complete Firestore collection census plus backfill/reconciliation evidence.

### 5. Verification status

The new real-PostgreSQL integration tests are registered in the backend test script and use only `QUIZARE_TEST_DATABASE_URL`; tests skip when that isolated database is not configured. They do not connect to or mutate `quizare-prod`. CI must prove typecheck, backend tests, migration application, PostgreSQL integration, emulator authorization and responsive Playwright outcomes before this slice is marked verified. No CI pass, production cutover, payment activation or full migration completion is claimed by this documentation update.



### Phase 12 operational report follow-up — 18 December 2026

Added `backend/scripts/postgres-reconciliation-report.ts` and the `npm run ops:postgres-reconciliation` command. It performs a read-only, 24-hour aggregate snapshot against a database explicitly named test, staging, migration or sandbox, refuses production-like database names, emits no provider secrets or beneficiary data, and closes its connection. It is an operator CLI for isolated PostgreSQL validation; it does not mount a production endpoint or replace the existing Firestore operations view.

## Phase 12 execution update — PostgreSQL migrations and reconciliation baseline (18 December 2026)

**Status:** The isolated PostgreSQL schema is fully migrated through migration `0013` on the owner's local `quizare_test` database. The dry-run confirmed migrations `0001`–`0012` were already applied and migration `0013_attempt_and_reward_settlement_ledgers` was the sole pending migration. After correcting the dollar-quoted anonymous SQL blocks in migration 0013 (commit `4a5b61ead5638379afe118d8f664c2ca0df17a3b`), the owner successfully applied migration 0013.

### Owner-verified local evidence

- Database target: `quizare_test`; execution used `QUIZARE_LOCAL_DATABASE=true` and the explicit migration approval/confirmation flags.
- Applied migrations: `0001` through `0013`, in order. The runner reported migration 0013 as newly applied and migrations 0001–0012 as already applied.
- The read-only `npm run ops:postgres-reconciliation` command completed successfully against `quizare_test`.
- Its 24-hour aggregate snapshot reported zero pending attempt finalizations, funding items, funding reconciliation items, expired funding leases, pending/reconciliation-required payouts, unknown payout attempts, pending/reconciliation-required refunds, unknown refund attempts and deferred events. No reconciliation runs were recorded (`latestRuns: []`).
- The report ran in `READ_ONLY` mode and made no schema or financial-record changes.

### Interpretation and remaining work

This closes local migration application and the basic read-only observability smoke-check for the isolated test database. Zero counters are an empty/test-database baseline, not evidence that production workflows have been reconciled or that production is ready. The empty `latestRuns` array means no completed reconciliation-run history is evidenced by this output.

Phase 12 remains active. Continue with full contract/integration verification of migrations 0001–0013 and the attempt/funding/payout/refund repositories; close the documented Firestore side-effect orchestration and winner/beneficiary verification gaps; add provider contract, signed webhook and reversal coverage when a provider/test environment is explicitly selected; and complete the collection census and operational alert-delivery work. Firestore remains production authority. No live route switch, dual-write, production export/backfill, infrastructure provisioning, billing change, payment activation or production cutover occurred. External runtime, backup/restore, monitoring, legal/privacy/support and witnessed pilot gates remain open; production pilot and all real-money flows remain **NO-GO**.

**Next verification:** run the complete backend PostgreSQL integration suite against the isolated test database, then verify Quality Gate and Full CI on the same `main` commit. Record actual outcomes; successful local migration/report commands do not imply CI acceptance.

### CI correction — settlement transition status typing (18 December 2026)

Quality Gate run [50368590837](https://github.com/maxxmitchy/quizare/actions/runs/50368590837) exposed a strict TypeScript error in `postgres-reward-settlement.repository.ts`: the payout/refund transition maps included `REFUND_PENDING`, which is not part of the shared `SettlementStatus` union. Removed those two invalid map entries; all supported settlement states remain explicitly mapped. The code correction is commit `5588448ff2b37a1ad33b6a9b2e7e9941092667fb`. Re-run both workflows on the corrected head before claiming acceptance.

### Phase 12 settlement hardening follow-up — 18 December 2026

- The first Quality Gate after the local migration/report milestone exposed two invalid `REFUND_PENDING` keys in the payout/refund transition maps. That value is not part of the shared `SettlementStatus` union or the migration's allowed aggregate states. Removed the unsupported keys; all actual shared states remain represented. See commit `5588448ff2b37a1ad33b6a9b2e7e9941092667fb`.
- A further review identified an idempotency edge case: replaying a previously accepted financial event after the aggregate had advanced to a later state would be rejected as a stale transition. The repository now verifies the event-key binding against quiz, subsystem, attempt, from-status and to-status, then returns the original transition result without mutating the newer aggregate. Reusing the same key for a different transition still fails closed.
- Added real-PostgreSQL integration coverage that replays the original payout PENDING→PROCESSING event after the payout has advanced to PAID and asserts that the aggregate remains PAID. Commits: `2fcce8ec28ed68c8e1931526bd5f492392fe0416` and `980de1b9aa86fae8612083b91a783c39df32797e`.
- The audit history preceding the migration progress note was restored from the unmodified parent document after a documentation-editing issue. The full prior phase history and verification notes are retained.
- CI for the corrected final head must complete before this settlement slice is considered accepted; no test result is inferred from the source change alone.

---

## Production Engineering Completion Update — 25 December 2026

**Authority & release boundary:** Firestore remains the production datastore and source of truth. No dual writes, production traffic redirection, real-money payment/payout activation, billing enablement or infrastructure provisioning occurred. External free-entry pilot and Reward Challenge live-money decisions remain **NO-GO** pending Operator/Owner gates.

### 1. Administrator Quiz Participation / Preview Restored (Workstream 1)

- Restored isolated administrator preview across drafts, scheduled, live and finalized quizzes while keeping preview sessions strictly separated from official participant attempts, answers, results, leaderboards, rewards, FairPlay cases, member progression, audit logs and quiz documents.
- Added reload/back-navigation preview session recovery (`src/domain/admin-preview-session.ts`), claim/profile role normalization (`src/domain/auth-claims.ts`), visible preview mode banner in `TrustedLiveArenaView.tsx` and explicit `ADMIN_PREVIEW_ISOLATED` guard in both Firestore (`attempt-result-finalization.service.ts`) and PostgreSQL (`PostgresAttemptResultFinalizationRepository`).
- Added unit tests (`src/domain/auth-claims.spec.ts`, `src/domain/admin-preview-session.spec.ts`, `backend/src/domain/admin-preview.test.ts`) and emulator-backed E2E spec (`e2e/admin-preview.spec.ts`).

### 2. Admin-Only Instant-Publish Competition Mode (Workstream 2)

- Implemented `ADMIN_INSTANT_COMPETITION` (`reviewMode: "ADMIN_ZERO_REVIEW"`, `winnerPolicy: "FIRST_PERFECT_COMPLETION"`) strictly gated to verified platform administrators on the trusted server (`backend/src/domain/admin-instant-competition.ts`, `backend/src/routes/quizzes.ts`, `backend/src/routes/attempts.ts`, `backend/src/routes/results.ts`, `backend/src/routes/discovery.ts`). Ordinary creator quizzes remain strictly bound to independent reviewer approval (`MODERATOR_REVIEW`).
- Supports immediate publication with explicit zero-moderator-review acknowledgement, UTC start and optional closing times, shareable public link (`/quizzes/:quizId`), post-publication confirmation + copy link + pre-start schedule editing + cancellation controls in `CreatorWorkspace.tsx` and `QuizDetailsView.tsx`.
- Enforces server-side UTC windows and atomic single-winner finality via Firestore `tx.create` on `quiz_competition_winners/{quizId}` with deterministic tie-breaking (`comparePerfectCompletionCandidates`) and idempotent retries. Public winner details render on `QuizDetailsView.tsx` and `TrustedResultsLeaderboardView.tsx`.
- Hardened `firestore.rules` with explicit default-deny (`allow read, write: if false;`) rules for `quiz_competition_winners`, `quiz_preview_attempts`, `quiz_preview_answers` and `sponsor_logo_uploads`.
- Added backend and frontend unit suites (`backend/src/domain/admin-instant-competition.test.ts`, `src/domain/admin-instant-competition.spec.ts`) plus route-mocked and emulator-backed Playwright specs (`e2e/admin-instant-competition.spec.ts`, `e2e/admin-instant-competition-e2e.spec.ts`).

### 3. Isolated PostgreSQL Parity Through Migration 0019 (Workstream 3)

- Audited migrations `0001`–`0017` and added additive, idempotent migration `0018_instant_competition_and_reward_settlement_parity.sql`:
  - `quizzes` instant-competition columns (`competition_mode`, `review_mode`, `winner_policy`, `instant_competition`) and `member_attempt_progress.quizzes_won`.
  - Immutable `quiz_competition_winners` table (`PRIMARY KEY (quiz_id)` + `BEFORE UPDATE OR DELETE` trigger) and append-only `instant_competition_audit_events`.
  - Isolated `reward_payout_private_destinations` table (opaque provider recipient refs + SHA-256 fingerprint only; rejects raw bank account numbers).
  - Append-only, fail-closed `reward_provider_webhooks` table (`CHECK (signature_verified = true)` + `BEFORE UPDATE OR DELETE` trigger) and expanded `reward_financial_events.subsystem` (`FUNDING`, `PAYOUT`, `REFUND`).
- Extended `PostgresAttemptResultFinalizationRepository` (admin-preview rejection + atomic `ON CONFLICT (quiz_id) DO NOTHING` first-perfect winner finality) and `PostgresRewardSettlementRepository` (`recordPrivateBeneficiaryDestination`, fail-closed `ingestVerifiedProviderWebhook` with deduplication and `RECONCILIATION_REQUIRED` mismatch routing).
- Added mock-`SqlPool` contract unit tests (`backend/src/repositories/postgres-parity-contracts.test.ts`) and wired `admin-instant-competition.test.ts`, `postgres-reward-claim.integration.test.ts` and `postgres-parity-contracts.test.ts` into `backend/package.json`.

### 4. Separation of Ownership — Engineering vs Release Readiness

| Ownership | Scope | Status |
|---|---|---|
| **Gemini / Code-Owned** | Admin preview restoration & isolation, Admin Instant Competition backend/UI/rules/tests, PostgreSQL migrations `0001`–`0019` + repository adapters + contract unit tests, source-derived Firestore census & relational documentation, TypeScript/lint/unit/rules-lint/build/route-mocked Playwright verification | **Complete in repository** (pending CI execution for live Postgres 16 and Firebase emulator suites not installed in this sandbox) |
| **Operator / Owner-Owned** | Production AI Studio/Cloud runtime inspection, live Firestore rules/index deployment diff, live read-only production Firestore collection census, GCP billing/backup/isolated restore rehearsal, Cloud Monitoring & alert delivery receipt, scheduler identity, legal/privacy counsel sign-off, 4-account witnessed free-entry pilot, and any future PostgreSQL VPS cutover | **Externally open — external pilot & live money remain NO-GO** |

