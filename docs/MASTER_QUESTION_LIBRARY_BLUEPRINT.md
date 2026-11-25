# QUIZARE — Master Question Library Blueprint

**Status:** Canonical domain contract and validation foundation implemented on main; Firestore persistence, editorial UI, import pipeline and indexed search remain future increments.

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

The first foundation increment defines the canonical TypeScript contract and pure validation rules in backend/src/domain/master-question.ts. It includes stable question IDs and integer versions, immutable version snapshots, stable option IDs, supported question formats, subject/topic/subtopic taxonomy, difficulty and tags, source/provenance and rights metadata, independent review state, publication state, and a separate version-bound protected answer-key contract.

The validator rejects malformed content, duplicate option identities/text, invalid taxonomy references, missing source/rights declarations, and missing licence evidence. Publication eligibility requires independent approval, a traceable source, and rights that are usable for a potentially commercial quiz platform. Non-commercial-only Creative Commons material is not automatically eligible. Taxonomy parent existence, role authorization, persistence transactions, immutable-version enforcement and reviewer conflict checks remain repository/service responsibilities and must be implemented before production use.

This increment does not migrate or rewrite existing question_bank records, alter quiz snapshots, expose answer keys, deploy indexes, or write to Firebase. Existing Question Store routes continue using their current legacy record shape until a separately tested adapter/migration is introduced.

## Suggested rollout
1. [x] Canonical taxonomy and question schema with validation tests.
2. Admin authoring and bulk import workspace.
3. Review and approval workflow with immutable revision records.
4. Search, filter, preview and batch selection in quiz creation.
5. Versioned quiz snapshots and retirement behavior.
6. Quality analytics, duplicate detection and library growth operations.

## Acceptance criteria
- A creator can find and add a useful set of questions in minutes, not one at a time.
- Every selectable question is approved and traceable to provenance.
- No client can read protected answer keys outside authorized workflows.
- Published quiz content is stable when the master library changes.
- Admins can safely grow and curate the library without duplicates or unreviewed publication.
