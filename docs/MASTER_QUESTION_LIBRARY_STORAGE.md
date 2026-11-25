# Master Question Library — Firestore storage contract

**Status:** Initial trusted persistence adapter implemented on `main`. No production migration or Firebase write has been run.

## Collection layout

The canonical library uses a new namespace and does not reuse or rewrite legacy `question_bank` documents:

- `master_questions/{questionId}` — current canonical record and lifecycle summary.
- `master_questions/{questionId}/versions/{version}` — immutable content and provenance snapshot for that version.
- `master_questions/{questionId}/answer_keys/{version}` — protected correct-option IDs bound to that exact version.
- `master_questions/{questionId}/reviews/{reviewId}` — reserved for version-specific editorial decisions in the review-workflow increment.
- `question_taxonomy/{taxonomyId}` — subject, topic and subtopic nodes.

The Admin SDK adapter is the only intended persistence boundary. Firestore client security rules default-deny unknown collections; do not add browser read access to answer-key paths. Admin SDK access bypasses Firestore Security Rules, so every API caller must be authenticated and authorized before invoking trusted store methods or returning protected data.

## Implemented in this increment

- Atomically creates a version-1 draft, immutable version snapshot and separate protected answer-key document.
- Validates question content, stable identity, answer-key option references and actor identity before persistence.
- Checks that subject, topic and optional subtopic exist, are valid and active, and have the exact expected parent relationship inside the same Firestore transaction.
- Rejects stable-ID collisions rather than overwriting an existing record.
- Provides trusted-server read primitives for the canonical record, a specific version and its protected answer key. The answer-key method is not a public route.
- Includes adapter tests for atomic writes, taxonomy mismatch, missing/inactive node protection, document-ID mismatch, ID collisions, invalid answer keys and separated reads.

## Compatibility and migration policy

- Existing `question_bank` records, nested legacy answer keys, moderation state, API response shapes and creator workflows remain unchanged.
- Existing quiz question snapshots and answer keys are not migrated, rewritten or re-pointed.
- New master records use independent IDs and collections. No dual-write is enabled.
- A future import/migration must be an explicit, dry-run-first operation with row-level validation, duplicate reporting, provenance/rights review, protected-answer-key verification and a reversible audit trail. It must not infer missing licence rights or auto-publish imported records.
- The legacy Question Store should only be adapted after contract tests prove that old records remain readable and old quiz snapshots remain immutable.

## Not yet implemented

Taxonomy administration, edit/version append workflow, independent reviewer assignment and decisions, publication/retirement transitions, import staging, indexed search, creator selection, batch add and quiz snapshot integration remain separate increments. No Firebase emulator or production data was changed by the implementation itself.
