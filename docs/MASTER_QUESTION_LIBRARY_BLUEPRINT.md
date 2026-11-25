# QUIZARE — Master Question Library Blueprint

**Status:** Canonical domain contract, trusted Firestore persistence adapter, administrator-only taxonomy API and security boundary tests implemented on main; editorial UI, review/publication workflow, import pipeline and indexed search remain future increments.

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

The storage contract and compatibility policy are documented in `docs/MASTER_QUESTION_LIBRARY_STORAGE.md`. New records use the separate `master_questions` and `question_taxonomy` namespaces. Existing `question_bank` records, API response shapes, nested legacy answer keys and quiz snapshots are not migrated, dual-written, or modified. No production Firebase writes or deployment have been performed.

Taxonomy administration, editing/version append workflow, reviewer assignment and decisions, publication/retirement transitions, import staging, indexed search, creator selection and quiz snapshot integration remain future service/UI increments. Firestore Security Rules continue to default-deny these new collections for browser clients; the trusted Admin SDK bypasses rules, so API authorization must be enforced before any store method is invoked or protected data is returned.

## Suggested rollout
1. [x] Canonical question model and validation tests.
2. [x] Trusted Firestore draft persistence, immutable initial version, protected answer-key separation, taxonomy integrity checks and legacy compatibility boundary.
3. [x] Administrator-only taxonomy API for subject/topic/subtopic creation, metadata updates, active-state management, hierarchy validation and audit records.
4. [ ] Admin authoring workspace and canonical question revision service.
5. [ ] Independent version-specific review and publication workflow.
6. [ ] Staged bulk import with preview, validation, duplicate reporting and no auto-publication.
7. [ ] Indexed search, creator preview, multi-select and batch add.
8. [ ] Versioned quiz snapshots and retirement behavior.
9. [ ] Quality analytics, duplicate detection and library growth operations.

## Acceptance criteria
- A creator can find and add a useful set of questions in minutes, not one at a time.
- Every selectable question is approved and traceable to provenance.
- No client can read protected answer keys outside authorized workflows.
- Published quiz content is stable when the master library changes.
- Admins can safely grow and curate the library without duplicates or unreviewed publication.
