# Master Question Pool — 5,000+ Question Operating Plan

## Current implementation baseline

The canonical library already uses immutable question versions, a separate protected answer-key collection, reviewer/admin separation, provenance and rights metadata, taxonomy validation, resumable import batches and cursor-based search.

The creator-facing published search currently:
- returns at most 20 questions per page;
- accepts up to eight normalized search terms;
- uses a Firestore prefix-token index for the first term and verifies all terms against the published immutable version;
- filters by subject, topic, subtopic, difficulty and question type;
- scans at most 1,000 canonical records per request and returns a cursor when more scanning is needed;
- fetches published versions in bounded batches rather than one serial read per question;
- returns only approved/published immutable versions and never reads or returns protected answer keys.

The admin editorial search returns 50 records per page and is separately permissioned. Reviewers see only eligible pending-review work and do not receive answer keys.

CSV import is deliberately bounded to 1 MB and 200 rows per batch. A 5,000-question seed is therefore a controlled series of at least 25 batches, not one oversized upload. Each batch can be resumed after navigation or a partial staging failure. Staging creates drafts only; independent review and publication remain mandatory.

## Editorial workflow for scale

1. **Taxonomy first.** Establish stable subject/topic/subtopic IDs before importing. Keep hierarchy stable; deactivate obsolete nodes rather than reusing IDs.
2. **Prepare source manifests.** Every source should have an owner, source title/reference, rights state, licence/attribution and permission evidence where applicable.
3. **Normalize source content.** Use consistent question type, difficulty, option IDs and answer-key letters. Avoid including answers in stems or explanations.
4. **Split imports.** Use deterministic files of no more than 200 data rows and 1 MB each. Give each file a stable source name and maintain a manifest with source, row range, batch ID and outcome.
5. **Preview before staging.** Resolve malformed rows, invalid taxonomy, missing provenance, invalid answer keys and duplicates. Do not stage until the batch is reviewed.
6. **Stage resumably.** Use the persisted batch list/detail and resume failed/remaining rows. Do not restart a partially staged batch under a new ID unless intentionally creating a new import.
7. **Editorial review.** Reviewers independently check correctness, ambiguity, distractor quality, explanation, source reliability, rights and taxonomy. The author cannot self-approve.
8. **Publish in controlled waves.** Start with small subject/topic cohorts, verify search and quiz selection, then publish the next wave.
9. **Maintain revisions.** Never overwrite a published version in place. A new version remains in review while the currently published version remains searchable.
10. **Retire safely.** Deactivate/retire questions with a reason; preserve historical quiz snapshots and immutable version/answer-key records.

## Duplicate detection — current behavior and limits

Import preview detects normalized duplicate question rows inside the same CSV batch. Normalization is case/diacritic/punctuation insensitive, and option ordering is now ignored when comparing otherwise identical rows.

This is not a global semantic duplicate detector across all existing batches or the full published library. Before a large seed, run source-level deduplication and use admin search to inspect likely matches. Do not automatically merge questions merely because their stems are similar: two questions may differ in clinical context, age group, jurisdiction, dose, date or intended learning objective.

Recommended duplicate-review categories:
- **Exact duplicate:** same normalized stem and same normalized option set.
- **Near duplicate:** same concept/stem with materially similar distractors; human review required.
- **Related but distinct:** same topic but different competency/context; retain both and tag appropriately.
- **Unsafe conflict:** conflicting answer keys or source claims; quarantine pending subject-matter review.

For a future global duplicate index, use a normalized stem fingerprint plus a separate content fingerprint over question type and sorted normalized options. Store candidate matches as review hints, not automatic merge instructions. Any index backfill must be resumable and run in bounded pages.

## Search and taxonomy acceptance at 5,000 records

Before importing all 5,000, seed a representative 500-question dataset across all subjects and test:
- common terms, rare terms, multi-term AND search and prefixes;
- diacritics and punctuation normalization;
- filters combined with text search;
- cursor continuation when the 1,000-record scan budget is reached;
- no duplicate/missing results across adjacent pages;
- search while a published question has a pending revision;
- unpublished drafts never appear in creator search;
- answer keys never appear in creator search or reviewer detail;
- inactive taxonomy nodes are excluded from new authoring but historical questions remain readable.

Record p50/p95 response time, scanned-records-to-results ratio, Firestore reads and empty-result rate. The 1,000-record scan budget is a deliberate per-request safety bound; a 5,000-record pool may require several cursor pages for broad/rare searches. Do not remove the bound without load/cost testing.

## Release gates for the first 5,000

- [ ] Taxonomy IDs and ownership approved.
- [ ] Rights/provenance manifest approved.
- [ ] Batch files validated (maximum 200 rows and 1 MB each).
- [ ] Import previews show zero unexplained invalid/duplicate rows.
- [ ] All staged rows have a recoverable batch and row identity.
- [ ] Reviewer independence and answer-key separation verified.
- [ ] Published search acceptance passed on the 500-question representative set.
- [ ] Search latency/read metrics reviewed before expanding to 5,000.
- [ ] Backup point exists and isolated restore rehearsal is signed off.
- [ ] Question content has subject-matter and editorial approval.

A target of 5,000 records is a scale target, not a claim that 5,000 reviewed/licensed questions are already present.
