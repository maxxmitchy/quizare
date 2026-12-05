# QUIZARE local browser test guide

This guide starts the application against a disposable Firebase Auth and Firestore emulator project. It is intended for hands-on review of the current UPSHIFT learning, editorial and portfolio experiences.

**The launcher and role helper are pinned to the local `demo-quizare` emulators. They clear service-account credentials and do not connect to `quizare-prod`. Do not replace the demo project values with production settings.**

## 1. Start the browser environment

Prerequisites:
- Node.js 22 or newer
- Java 21 or newer (required by the Firebase emulators)
- npm dependencies installed

From the repository root:

```bash
npm ci
npm run dev:emulator
```

Wait for the emulator and server startup messages, then open:

**http://127.0.0.1:3000**

Keep this terminal running while testing. The command starts Auth on port 9099, Firestore on port 8080 and the full-stack app on port 3000. Press Ctrl+C to stop all three.

The emulator is intentionally disposable. Unless you explicitly configure Firebase emulator import/export, its accounts and data are cleared when the emulator process exits.

## 2. Create isolated test identities

Use the browser's sign-up flow to create five accounts with email/password:
- one author
- one independent reviewer
- one separate publisher
- one learner
- one community moderator

Use test-only email addresses. After creating each account, open a second terminal at the repository root and assign its local role:

```bash
npm run role:bootstrap:emulator -- author@example.test AUTHOR
npm run role:bootstrap:emulator -- reviewer@example.test REVIEWER
npm run role:bootstrap:emulator -- publisher@example.test ADMIN
npm run role:bootstrap:emulator -- learner@example.test LEARNER
npm run role:bootstrap:emulator -- moderator@example.test MODERATOR
```

Replace the example addresses with the exact addresses you registered. The helper:
- connects only to `127.0.0.1:9099` and `127.0.0.1:8080`
- marks the local account's email as verified
- assigns only the requested local role and keeps author, learner, reviewer, moderator and publisher identities separate
- removes any service-account or ADC credential variables before initializing the Admin SDK

After assigning each role, sign out and sign back in in the browser so Firebase refreshes the account's custom claims. The learner must use the LEARNER role. It has no authoring, editorial-review or publishing permissions. Keep all five identities separate; do not give the learner the AUTHOR role. The moderator identity is for the Community moderation queue and must not be combined with an author or learner account.

## 3. Walk through Learning

Sign in as the learner and open **Learn**:
1. Browse the Learning Library and inspect course summaries, outcomes, modules and lesson order.
2. Open a course and check locked/prerequisite lesson states.
3. Start a lesson, use the slide/lesson navigation, leave and return, and confirm the saved position resumes.
4. Complete a lesson and inspect the feedback controls. Submit a rating and useful next-step feedback.
5. Inspect the course recommendations and confirm they are suggestions rather than access restrictions.

## 4. Exercise the editorial lifecycle

Use the three separate editorial identities. The pharmacy operations template is a **draft starter**, not pre-approved production content.

**Author**
1. Sign in as the author and open Learn → Editorial workspace → My courses.
2. Start a new course from **Run a safe and reliable community pharmacy**.
3. Give it a unique course ID for this emulator session.
4. Inspect and edit the metadata, outcomes, modules, lessons, exercises and sources.
5. Save the draft, refresh the page and confirm it remains in My courses.
6. Submit for review. Confirm the submitted version is locked and recorded in immutable version history.

**Reviewer**
1. Sign out, sign in as the reviewer and open the Review queue.
2. Open the submitted course and inspect the content snapshot and sources.
3. Confirm the author's identity is not exposed in the reviewer view.
4. Test **Request changes** on one run: return to the author, revise and resubmit a new version.
5. On the approved run, record a substantive assessment and approve the exact submitted version.

**Publisher**
1. Sign out, sign in as the separate publisher and open the Publish queue.
2. Open the approved course and confirm the independent approval is visible.
3. Publish the approved version.
4. Sign in as the learner and confirm the course is now in the Learning Library.

## 5. Verify immutable revision delivery

After publishing version 1:
1. As the learner, open the course and start a lesson. This pins that learner's progress to the version they started.
2. As the author, start a revision from the existing published workflow. Edit the lesson content without changing lesson IDs or order.
3. Submit the new version, have the reviewer approve it, then publish it as the separate publisher.
4. Return as the original learner and confirm the lesson content remains pinned to version 1.
5. Sign in as a new learner and confirm the new learner receives version 2.

Also try the blocked cases:
- author attempting to approve or publish
- reviewer attempting to publish
- an unrelated editor opening another author's draft
- a revision that reorders or removes existing lesson IDs
- a course draft attempting to claim a built-in or already-published course ID
- a published revision referencing a course that is not published

The first three must be rejected by role/ownership boundaries. The latter cases must be rejected without changing the existing published snapshot.

## 6. Check responsive behaviour

Use browser DevTools device emulation and inspect the key Learning and Editorial screens at these widths:
- 320 px and 390 px — small and typical mobile
- 768 px — tablet portrait
- 1024 px — tablet landscape / compact desktop
- 1440 px — desktop

Check for horizontal overflow, clipped course titles, inaccessible controls, crowded form fields and reviewer/publisher actions falling below the fold. Repeat important screens in light and dark themes.

## 7. Coach, AI Workforce, Build and Community walkthrough

**Personal Coach**
1. Sign in and open Coach. Inspect Ask, Plan, Learn and Review.
2. Confirm Advancement, Learning and Build context permissions are off by default. Enable one, send a message and confirm the permission resets.
3. Start a new conversation, send two turns, reload Coach and confirm the conversation and both turns are restored. Open another saved conversation and switch back.
4. Delete a conversation and confirm it disappears from the saved-conversation selector. Confirm a second signed-in account cannot read or delete the first account's conversation through the authenticated API.
5. Confirm the latest ten prior messages provide conversational continuity, while live workspace context is requested separately and never inherited from an earlier message.
6. If no backend model key is configured, confirm the UI reports an unavailable provider rather than fabricating a response.
7. To test live generation, configure the backend-only `COACH_MODEL_API_KEY`, `COACH_MODEL_NAME` and approved HTTPS base URL in your ignored local backend environment, then restart the server. Never use production credentials in the emulator.

**AI Workforce**
1. Open the AI Workforce panel below Coach. Exercise Research, Creation and Review with synthetic source material.
2. Inspect the persisted work item, model and token usage. Confirm workspace context is optional and off by default.
3. Accept one draft and dismiss another. Acceptance records your decision only; it does not publish, send, purchase or update another domain.
4. Research analyses only the material supplied in this release; it does not browse the web or invent citations.

**Build and independent peer review**
1. Sign in as the author and create a private sample in Build.
2. Invite the separate learner account using its member handle and explicitly consent to sharing the selected snapshot.
3. Sign in as the learner, accept the invitation and submit an assessment.
4. Return as the owner and confirm the feedback is marked as independent-review provenance. Private attachments and other workspace records remain excluded.

**Community and moderation**
1. Sign in as a member and create a private draft. Confirm it is visible only to its owner.
2. Create a member-visible discussion. Confirm it remains pending and is not in the feed.
3. Sign in as the moderator and approve it. Sign in as another member and confirm it appears.
4. Submit a reply; confirm it also requires moderation. Approve it as the moderator.
5. Report the discussion and use the moderator queue to take action. Confirm the content is hidden from the member feed.
6. Restore hidden content from the moderator queue when the review outcome permits it.

Community discussion and comments are informal peer exchange, not independent professional verification. Use Build's separate reviewer workflow when an artifact needs an attributable independent assessment.

## 8. Other UPSHIFT surfaces and known local limits

You can also inspect the existing Build workspace, opportunity flows, portfolio sharing controls and public profile projection in the same local app. Use test-only content and accounts.

The local launcher does not start Cloudflare R2, Firebase Storage or ClamAV. Private artifact uploads are designed to fail closed until a malware scanner is configured; do not treat a local upload failure as a browser regression. Real payment and payout flows are not enabled for this manual review.

## 9. Automated regression runs

Stop the manual `dev:emulator` session before running the automated browser suite, because both use the same emulator and app ports.

```bash
npm run test:e2e
npm run test:authz
```

The Playwright suite covers desktop, tablet and mobile Chromium journeys. The authorization suite runs the backend's Auth/Firestore emulator tests. These automated checks complement, but do not replace, your visual review in the browser.
