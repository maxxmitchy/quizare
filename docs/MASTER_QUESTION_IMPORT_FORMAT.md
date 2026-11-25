# QUIZARE master-question CSV import format

The administrator-only preview endpoint accepts a raw `text/csv` request body:

`POST /v1/master-questions/imports/preview?sourceName=pharmacology.csv`

Send a Firebase-authenticated, verified administrator token. The request body is the CSV file itself, not JSON or base64. Maximum size is 1 MB and maximum row count is 200. The parser requires a header row, strict column names, quoted cells and at least one data row.

## Exact header order

```csv
questionType,stem,optionA,optionB,optionC,optionD,optionE,optionF,optionG,optionH,correctOptions,explanation,difficulty,subjectId,topicId,subtopicId,tags,sourceTitle,sourceUrl,sourceReference,authorOrPublisher,rightsState,licenceName,licenceUrl,attributionText,permissionEvidenceRef
```

- `questionType`: `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, or `TRUE_FALSE`.
- `optionA` through `optionH`: provide between two and eight options; leave unused cells empty.
- `correctOptions`: option letters, e.g. `A` or `A|C`. The answer key is never included in the preview response and is persisted separately.
- `difficulty`: `FOUNDATIONAL`, `INTERMEDIATE`, `ADVANCED`, or `EXPERT`.
- `subjectId`, `topicId`, and optional `subtopicId`: stable taxonomy IDs.
- `tags`: optional tags separated by `|`.
- `rightsState`: one of the canonical rights states. Creative Commons attribution and licensed-material evidence requirements apply.
- Quote any cell containing commas, quotes or line breaks; escape an embedded quote by doubling it.

## Preview behavior

The API validates every row against the canonical draft contract and answer-key rules. It reports each row as `READY`, `INVALID`, or `DUPLICATE`. Duplicate detection currently compares normalized question type, stem and option text within the uploaded file only; it does not claim cross-library or semantic duplicate detection.

The preview is stored under `master_question_imports/{batchId}`, with row content in `rows/{rowNumber}` and correct answers isolated in `protected_answer_keys/{rowNumber}`. Firestore browser access is denied for the entire import namespace, including administrators with client-side custom claims.

**Preview does not create canonical questions, does not submit anything for review, and never publishes.** Taxonomy existence/active-parent checks are performed by the trusted canonical question store when a later draft-staging operation is introduced. Draft staging, idempotent retry handling and cross-library duplicate detection are not part of this preview increment.
