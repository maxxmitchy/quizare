# QUIZARE production acceptance, operations and legal review

**Review date:** 26 November 2026  
**Production origin exercised:** \`https://quizare.ai.studio\`  
**Current decision:** **NOT APPROVED for an external pilot yet.** Engineering evidence is materially stronger, but live account-provider acceptance, a managed-backup restore, alert delivery and legal sign-off are still outstanding.

This is an evidence register, not a statement that unperformed production actions have happened.

## 1. Authentication acceptance

The client implements email/password registration, email verification and resend, email/password sign-in, password reset, Google popup sign-in, sign-out and session restoration. The trusted API verifies Firebase ID tokens and revocation state; verified-email middleware protects competition and results routes.

The new \`e2e/auth-acceptance.spec.ts\` covers in the isolated \`demo-quizare\` emulators:
- Email/password registration.
- Retrieval and application of the email-verification action code.
- Rejection of an unverified account by a verified-only quiz route.
- Sign-out and sign-in after verification.
- Acceptance of the verified identity by the verified-only route.
- Password reset and sign-in with the new password.
- Google popup flow using the Auth emulator mock OAuth page.

**The emulator does not certify the production Google OAuth client, consent screen, authorized domains or real Google account flow.** A real production Google sign-in remains a witnessed manual test.

The owner already supplied production smoke evidence: root 200, liveness 200, Firestore readiness 200, authenticated verified profile read 200 and CORS preflight 204. This verifies one authenticated profile read, not every production authentication journey.

Run `npm run acceptance:sweep` from the project root for the full local/emulator acceptance batch. It runs lint, unit tests, Firestore rules, Auth/Firestore emulator tests, the export/import recovery drill, backend typecheck/tests, build, responsive browser tests, optional Terraform validation and (when a fresh token is supplied in the environment) read-only production smoke checks. Run `npm run ops:inspect-production` separately with a correctly selected `quizare-prod` gcloud project to inspect actual backup schedules, READY backups, uptime checks, alert policies and notification channels. Both commands are non-deploying; neither performs a managed production restore or sends an alert test.

Live sign-off still requires new account registration, email delivery/link verification, login, password recovery, real Google sign-in, sign-out/session invalidation, private-route denial, unverified-account restrictions and suspended-account rejection. Record UTC timestamps only; never retain passwords, tokens, reset links or verification codes in tickets or CI logs.

## 2. Competition lifecycle acceptance

The existing \`backend/src/competition-lifecycle.emulator.test.ts\` exercises independent creator/reviewer/participant actors plus a separate platform moderator, free registration and duplicate prevention, deterministic attempt reconnect, preserved question deadlines, premature-timeout rejection, server-enforced timeout scoring, moderator-only closure, advisory FairPlay appeal, moderator clearance and disqualification, unresolved-tie blocking, complete tie-group ordering, official leaderboard finalization, participant result visibility, idempotent repeat finalization, reward winner disqualification and next-candidate promotion beyond 450 candidates, and audit events.

**Updated FairPlay capability (26 December 2026):** In addition to the pre-finalization participant explanation while a FairPlay case is pending review, the codebase now implements a Stage 2 post-disqualification appeal workflow (`POST /v1/results/attempts/:attemptId/disqualification-appeal`, `GET /v1/results/fairplay-appeals/mine`, `GET /v1/results/fairplay-appeals`, `POST /v1/results/fairplay-appeals/:appealId/decide`) with a 7-day submission window, validated opaque evidence references, strict independent-moderator conflict-of-interest checks (excluding participant, creator, reviewer, and original decision-maker), immutable terminal decisions, participant notifications, and an explicit non-mutating manual correction procedure (overturned appeals never silently rewrite finalized `quiz_results` or financial ledgers). Operational manual-correction SOP sign-off, emulator CI verification, and legal counsel review of the appeal policy remain required before public pilot launch.

A witnessed production rehearsal with four separate accounts is still required: creator submission/reviewer approval opening registration, free participant registration, start/answer/reconnect/timeout, FairPlay explanation and decision, disqualification and Stage 2 appeal review, tie resolution, official result publication and repeat/refresh idempotency. Keep entry fees and real-money payouts disabled.

## 3. Backup and restore

\`npm run test:recovery-drill\` creates synthetic linked user, quiz, attempt, answer, result, FairPlay, leaderboard and audit records in the Firestore emulator; exports emulator data; starts a fresh emulator from the export; and verifies eight restored records and cross-document relationships. It refuses to run outside \`demo-quizare\`, refuses an already-running emulator, and rejects production service-account credentials.

This is a **local emulator export/import drill**, not a production Firestore backup or restore.

Firestore scheduled backups require billing. The official documentation states that daily or weekly schedules are supported (up to 14 weeks retention); backups contain documents and index configuration but not Firebase Security Rules or TTL policies; restore creates a new database in the same project and location rather than overwriting the source database. After restore, rules and IAM must be checked/applied and TTL policies reapplied if used.

Recommended initial control: daily backup with 14-day retention, and separately decide on PITR after reviewing cost. Do not enable either feature without billing/cost approval.

Production rehearsal:
1. Read-only inspect backup schedules and available backups in \`quizare-prod\`.
2. If none exists, obtain explicit billing approval and configure the approved daily schedule.
3. Wait for a backup to reach READY; record resource name, snapshot time, source database and expiry.
4. Restore to a new uniquely named database in the same project and region, e.g. \`quizare-recovery-YYYYMMDD\`; never select \`(default)\` as the destination.
5. Keep the restored database disconnected from production traffic and point an isolated test API at the recovery database ID.
6. Reapply/verify Firestore rules, IAM, TTL policies and query/index behavior.
7. Validate profiles, quizzes/questions, attempts/answers/results, FairPlay cases, audit history and published leaderboards.
8. Test Auth recovery separately; Firestore backups do not back up Firebase Authentication users or custom claims.
9. Record elapsed time, data gaps, RPO/RTO, operator and independent reviewer.
10. Retain/delete the recovery database only under an approved data-handling plan.

## 4. Monitoring and alerts

\`ops/monitoring\` contains Terraform for a 60-second HTTPS homepage content check, a 60-second \`/health/ready\` check, and alert policies for each check when success ratio falls below 90% for two minutes.

No Terraform apply, uptime-check creation, notification-channel test, budget alert or on-call assignment has been evidenced. Before calling monitoring active:
- Create and verify an operator-owned notification channel.
- Review the Terraform plan and any monitoring charges.
- Apply only after owner approval.
- Confirm both checks and policies appear in \`quizare-prod\`.
- Send a test notification and record operator receipt.
- Configure budget notifications and backup-job failure/missing-backup alerts.
- Assign primary and backup responders with response hours and escalation path.

A green readiness smoke test is not a monitoring or alert-delivery test.

## 5. Nigerian legal and participant-safeguard review

This is an engineering readiness checklist, **not legal advice or legal sign-off**. A Nigerian data-protection/legal professional must review the actual entity, processing purposes, data flows, age group, competition model and vendor contracts before launch.

### Data protection and cross-border transfers

Approve a privacy notice identifying the legal data controller and contact details; categories and purposes; lawful bases; Firebase/Google Cloud and other processors; data locations; retention; access controls; international transfers and safeguards; rights/complaint channels; and any profiling/automated decision support with human review.

**Cross-border transfer is a specific issue:** the current Firestore database is documented in \`europe-west3\`. Counsel must assess the NDP Act's cross-border transfer requirements, map actual data flows/processors, and document the applicable adequacy or statutory transfer basis and safeguards before real participant data is collected.

### Children and age eligibility

Section 31 addresses processing children's personal data, parental/guardian consent and age/consent verification, subject to statutory exceptions. Until counsel approves an age/consent model and the product implements safeguards, restrict the pilot to adults and do not invite minors. Do not rely on a simple checkbox as age verification.

### FairPlay and human review

FairPlay signals should remain advisory. A human moderator must review evidence and record a reasoned decision. Participants must have a clear way to provide context before a decision is finalized. Counsel should confirm the process and notices meet applicable safeguards for decisions based solely on automated processing that may have significant effects.

### Security and breach response

The Act requires appropriate technical and organisational safeguards and timely restoration capability. Section 40 requires notification to the Commission within 72 hours where a breach is likely to risk individuals' rights and freedoms, and communication to affected data subjects where a high risk is likely. Prepare breach triage, evidence preservation, a notification decision log, regulator/contact details and participant communication templates.

### Other decisions/documents

- Terms of Service and competition-specific rules.
- Privacy and cookie/analytics notices where relevant.
- Retention schedule for accounts, attempts, answers, FairPlay evidence, appeals, audit and support records.
- Access, correction, export and deletion request workflow, with lawful retention exceptions for integrity/dispute records.
- Age/eligibility and guardian-consent policy if minors may ever be admitted.
- Cancellation, postponement, tie-break, result correction and dispute rules.
- FairPlay evidence standards, moderator independence, appeal scope and timelines.
- Copyright/licensing policy for question content and source material.
- Support contact, complaints handling, incident escalation and service-status communications.
- Assessment of whether QUIZARE is a data controller/processor of major importance under the Act and GAID 2025, including registration, compliance audit returns and DPO requirements if applicable.
- Vendor data-processing agreements and international transfer safeguards.

Official references:
- Nigeria Data Protection Act 2023: https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf
- NDPC NDP Act GAID 2025: https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf

## 6. Final go/no-go register

| Gate | Evidence | Status |
|---|---|---|
| Production HTTP/API/Firestore | Owner-run root 200, liveness 200, readiness 200 | PASS |
| Authenticated API and CORS | Owner-run verified profile 200, CORS 204 | PASS |
| Email/password, verification, reset | Emulator browser acceptance added; run locally/CI and repeat on production | PENDING |
| Google sign-in | Emulator mock OAuth test added; real production account test remains | PENDING |
| Competition backend lifecycle | Existing Auth/Firestore emulator test covers registration through official result publication | IMPLEMENTED; rerun required |
| Full browser competition journey | Role governance/registration covered; live attempt-to-results rehearsal outstanding | PENDING |
| Post-disqualification appeal | Not implemented | OPEN PRODUCT GAP |
| Emulator recovery drill | Script and CI step added; execution evidence required | PENDING |
| Runtime and service identity | Source docs identify intended configurations; serving runtime and effective service identity need live confirmation | PENDING |
| Managed production backup/restore | No schedule/READY backup/restore evidence; billing approval required | BLOCKED |
| Monitoring and alert delivery | Terraform prepared; no apply or delivery test evidenced | BLOCKED |
| Legal and participant safeguards | Checklist prepared; no counsel approval or final policies evidenced | BLOCKED |

**Go/no-go:** do not invite external pilot users until production authentication tests, witnessed competition rehearsal, managed backup/restore, alert delivery and legal/privacy approvals are recorded. Continue free-entry only; payments and real-money prize disbursement remain out of scope.
