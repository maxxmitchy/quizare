# QUIZARE — Master Question Library Blueprint

**Status:** Canonical schema, trusted draft and immutable revision persistence, administrator-only taxonomy and authoring APIs, independent version-specific review and administrator-controlled publication APIs, CSV preview and retry-safe draft staging, indexed published-question search, creator selection and trusted quiz snapshot integration are implemented on main. Transactional cross-library duplicate prevention, import-time exact and likely duplicate detection, and a fingerprint backfill utility are implemented. The existing library still requires a dry-run review and an explicitly approved backfill before the fingerprint registry is complete. Retirement handling for historical quiz snapshots, quality analytics and scaled editorial operations remain outstanding.

## Product goal
Provide a centrally managed library of reviewed, publication-ready questions that quiz creators can search and add to their own quizzes in batches. This should replace repetitive manual question authoring for common topics while preserving creator control over quiz composition.

The long-term initial target is approximately **5,000 high-quality questions** across a broad range of subjects. This is a quality target, not a requirement to publish 5,000 questions before the library can launch.

## Creator experience
1. A creator opens question selection while preparing a quiz.
2. They search by natural-language query and browse by subject, topic, subtopic, difficulty, question format and tags.
3. They preview the complete question, options, explanation and source/provenance.
4. They select one or many questions and add them to the quiz in one action.
5. They reorder selected questions and configure quiz-specific settings without modifying the canonical library record.
6. The quiz snapshot preserves the exact approved question version used at publication.

## Editorial and administrative management
Administrators and authorized editors can create, import, edit, retire and archive questions; manage taxonomy; assign reviewers; require source evidence; detect duplicates; validate answer-key completeness and question quality; track revisions; inspect usage and quality metrics; and bulk import/export through a validation and review queue. Imports must never auto-publish unreviewed content.

## Required question record
- Stable question ID and version.
- Stem and question type.
- Options and correct answer key, with strict authorization.
- Explanation/rationale.
- Subject, topic, subtopic, difficulty and tags.
- Source/provenance, author/editor and rights/licence metadata.
- Review state, reviewer decisions, notes and timestamps.
- Publication state, effective dates and retirement metadata.
- Created/updated timestamps and audit references.

## Integrity rules
- Only approved, published versions are available for creator selection.
- Answer keys are never exposed to unauthorized clients.
- Adding a library question to a quiz creates a versioned snapshot; later library edits do not silently rewrite published or in-progress quizzes.
- Retired questions remain available to historical quizzes through retained versions.
- Imports are staged, validated, deduplicated and reviewed before publication.
- Copyright and licensing status must be explicit; do not ingest arbitrary copyrighted question banks without permission.
- AI-assisted drafting may help editors, but cannot bypass independent review or provenance checks.
- Search must remain responsive at 5,000+ questions through pagination and indexed filters.

## Implementation boundary — 26 November 2026

The canonical TypeScript contract and pure validation rules live in `backend/src/domain/master-question.ts`. They define stable question IDs and integer versions, immutable version snapshots, stable option IDs, supported question formats, subject/topic/subtopic taxonomy, difficulty and tags, source/provenance and rights metadata, independent review state, publication state, and a separate version-bound protected answer-key contract.

The trusted Admin SDK persistence adapter lives in `backend/src/repositories/master-question-store.ts`. It atomically creates a new version-1 draft, immutable version snapshot and separate protected answer-key record. It validates content and answer-key references and checks taxonomy node shape, active state, document identity and parent relationships inside the Firestore transaction. It rejects ID collisions. Trusted read primitives keep the answer key separate from public content; the answer-key method is not a public route and callers must authorize before using it.

The immutable revision adapter lives in `backend/src/repositories/master-question-revision-store.ts`. It appends the next version and version-bound answer key in one Firestore transaction, checks the caller's expected version to prevent lost updates, revalidates active taxonomy relationships and resets a returned draft to DRAFT for a fresh review cycle. Existing version and answer-key documents are never overwritten. Published, retired and archived questions cannot be edited in place; a later publication workflow must add explicit published-version pointers before supporting revisions to live questions.

Taxonomy administration lives in `backend/src/routes/question-taxonomy.ts`, with administrator-only authorization, hierarchy validation and audit records. The storage contract and compatibility policy are documented in `docs/MASTER_QUESTION_LIBRARY_STORAGE.md`. New records use the separate `master_questions` and `question_taxonomy` namespaces. Existing `question_bank` records, API response shapes, nested legacy answer keys and quiz snapshots are not migrated, dual-written, or modified. No production Firebase writes or deployment have been performed.

The revision adapter has focused tests for append-only version/key creation, stale-version conflicts and protection against in-place edits to published questions. The administrator-only authoring API is mounted at `/v1/master-questions`: it creates drafts, retrieves a question and its version history, and appends revisions. Request payloads use strict allowlists, and API responses never include protected answer keys. The emulator authorization test covers role denial, creation, retrieval, version history, revision, stale revision rejection and audit records. CSV imports now support administrator-only persisted batch retrieval and explicit staging. Each READY row receives a deterministic canonical question ID and trusted import provenance; staging creates the canonical record, immutable version and protected answer key through the existing persistence adapter. A retry after partial completion safely reuses the matching imported draft rather than creating a duplicate. Row-level staging failures are retained with actionable codes and can be retried. Staged records remain DRAFT and UNPUBLISHED; no review submission or publication is triggered. The administrator workspace supports question authoring, review and publication; a dedicated reviewer-assignment workflow remains a future increment. Indexed search is now available through an authenticated creator-facing endpoint: Firestore prefix tokens are generated from canonical content and provenance on creation and revision; queries are bounded, paginated, filterable by taxonomy, difficulty and question type, and return only the exact immutable published version. The search response excludes protected answer keys. Duplicate identity is a SHA-256 fingerprint of normalized question type, stem and order-independent option text; it deliberately excludes option IDs, taxonomy, explanation, difficulty, provenance and protected answer keys. Canonical creation reserves the fingerprint in the same Firestore transaction as the question, immutable version and protected key. Revisions atomically release the previous fingerprint and reserve the new one, rejecting collisions with another canonical question. CSV preview checks the exact registry and bounded token-indexed candidates, blocks exact library duplicates from staging, and displays likely matches as advisory warnings for administrator judgement. The registry is server-only under Firestore Security Rules. Existing records created before this feature require the dry-run-first `backend/scripts/backfill-master-question-fingerprints.ts` utility (`npm run backfill:master-question-fingerprints`; add `--apply` only after reviewing the dry-run output). The backfill reports fingerprint collisions without overwriting the existing owner; resolve any collisions before treating legacy enforcement as complete. Creator-facing selection is implemented through `src/components/MasterQuestionPicker.tsx`, including preview, multi-select and batch add. Quiz creation and question-set updates resolve selected canonical references on the trusted server, validate the exact currently published immutable version, retrieve the protected answer key server-side and persist a quiz-specific snapshot. Retirement behavior for historical snapshots still requires explicit implementation and tests. Independent version-specific review decisions and administrator-controlled publication are now implemented as a separate workflow: review decisions are append-only under each question version, authors cannot review their own questions, reviewer-only accounts make decisions, and publication requires an exact-version approval plus a valid version-bound protected answer key and publishable rights. Firestore Security Rules default-deny the new collections for browser clients; trusted Admin SDK routes must authorize before invoking store methods or returning protected data.



## Starter taxonomy and first editorial batch

The initial operational taxonomy is defined by `backend/scripts/seed-master-question-taxonomy.ts`: Science, Mathematics, English Language, Nigerian Studies and Digital Literacy, with topic and subtopic children. The script is idempotent, refuses conflicting existing IDs, uses the authenticated administrator API (therefore producing normal audit records), and is dry-run unless `--apply` is supplied.

The original 15-question starter CSV is `backend/data/master-question-starter-batch.csv`. It is explicitly labelled as an AI-assisted QUIZARE editorial draft. The import helper previews it against the live library and blocks staging if any row is invalid or an exact duplicate. Staging creates DRAFT/UNPUBLISHED canonical records only; it never submits, reviews or publishes questions.

To bootstrap after signing in as a verified administrator and obtaining a fresh Firebase ID token:

```bash
cd ~/projects/quizare/backend
export QUIZARE_ADMIN_ID_TOKEN='YOUR_FRESH_ADMIN_FIREBASE_ID_TOKEN'
npm run bootstrap:master-question-library
```

The command seeds taxonomy through the audited API and then previews and stages the starter batch. It defaults to `https://quizare.ai.studio`; set `QUIZARE_API_URL` only when intentionally targeting another environment. Inspect the persisted batch and draft questions in the administrator workspace. An independent reviewer must approve each exact version before an administrator can publish it.

The emulator acceptance suite already exercises administrator-only taxonomy management, import preview and retry-safe staging, cross-library duplicate enforcement, independent version-bound review, administrator publication, published-only search, and quiz selection from an immutable canonical snapshot. Run it with the Auth and Firestore emulators available:

```bash
cd ~/projects/quizare/backend
npm run test:authz
```

## Suggested rollout
1. [x] Canonical question model and validation tests.
2. [x] Trusted Firestore draft persistence, immutable initial version, protected answer-key separation, taxonomy integrity checks and legacy compatibility boundary.
3. [x] Administrator-only taxonomy API for subject/topic/subtopic creation, metadata updates, active-state management, hierarchy validation and audit records.
4. [x] Immutable draft revision persistence with optimistic version checks and protected version-specific answer keys.
5. [x] Administrator-only authoring HTTP endpoints.
6. [x] Independent version-specific review and administrator-controlled publication workflow, with administrator authoring/review/publication workspace; dedicated reviewer assignment remains pending.
7. [x] CSV import preview and draft staging: persistent batches, strict parsing, canonical draft validation, within-file and cross-library exact duplicate reporting, likely-match warnings, protected answer-key storage, administrator-only retrieval and explicit retry-safe staging into unpublished DRAFT records. Exact matches are excluded from staging; likely matches remain visible as advisory warnings.
8. [x] Indexed published-question search with bounded prefix-token lookup, filters and cursor pagination; creator preview, multi-select and batch add.
9. [x] Trusted version-specific quiz snapshots with protected answer-key resolution. [ ] Explicit retirement behavior and historical snapshot regression tests.
10. [x] Transactional fingerprint uniqueness for new canonical questions and revisions, plus exact and likely duplicate checks in CSV preview. Legacy library fingerprint backfill and collision resolution remain an operational rollout step.\n11. [ ] Quality analytics and scalable library-growth operations.

## Acceptance criteria
- A creator can find and add a useful set of questions in minutes, not one at a time.
- Every selectable question is approved and traceable to provenance.
- No client can read protected answer keys outside authorized workflows.
- Published quiz content is stable when the master library changes.
- Admins can safely grow and curate the library without duplicates or unreviewed publication.
