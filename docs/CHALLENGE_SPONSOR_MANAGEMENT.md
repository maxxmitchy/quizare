# Challenge sponsor management

## Production persistence

Challenge sponsor records are stored as the `sponsors` array on the Firestore `quizzes/{quizId}` document. Only the authenticated, email-verified trusted API may create upload tickets or mutate this array. The API verifies challenge ownership (or a trusted administrator claim), validates HTTPS sponsor websites, verifies uploaded image signatures and byte size, binds each logo URL to its R2 object key, and writes an audit event. Browser Firestore writes remain denied by the existing rules.

Logo bytes are uploaded directly to Cloudflare R2 using a five-minute, content-type-bound, no-overwrite presigned PUT URL. Configure the same existing Learn asset storage variables (`R2_CONFIG_JSON`, or `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_PUBLIC_BASE_URL`). Supported images are JPEG, PNG, WebP and GIF, maximum 10 MiB. The public base URL must serve objects under `/sponsor-logos/...`.

## Dashboard workflow

Open Creator Workspace → Sponsors. Select a challenge, upload a logo, enter the sponsor name and HTTPS website, then choose Add sponsor and Save sponsors. Existing entries can be edited or removed. A challenge supports up to 10 sponsors. Public challenge details display each logo and name as a link to its website.

## Firestore rules

No Firestore rules update is required. The API uses the Firebase Admin SDK after authentication, verified-email and ownership checks; client writes to `/quizzes/{quizId}` remain denied. Do not add a client-side write exception for `sponsors`.

## Optional PostgreSQL adapter

Migration `0017_quiz_sponsors.sql` creates `quiz_sponsors` and adds the optional `quizzes.creator_id` ownership column required by the adapter. The PostgreSQL repository is deliberately not wired into production routes: Firestore remains authoritative. A future staging import must populate `quizzes.creator_id` from the verified Firestore `creatorId` before calling `PostgresQuizSponsorRepository.replaceForQuiz`. The repository uses a row lock, verifies creator ownership, replaces the sponsor set in one transaction, and enforces the same 10-record/name/HTTPS/logo metadata constraints.
