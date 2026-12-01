# UPSHIFT on Quizare — Integration Blueprint

**Document ID:** UPSHIFT-INT-001  
**Status:** Proposed implementation authority — planning baseline, not an implementation claim  
**Version:** 1.0.1  
**Prepared:** 1 December 2026  
**Primary repository:** maxxmitchy/quizare  
**Source repository:** maxxmitchy/Primer  
**Primary branch:** main

| Baseline | Commit |
|---|---|
| Quizare main | `1c19a5d64fcadd17629d5bf93c162239c776b5cc` |
| Primer main | `e13ac015661c6baabc63afbfb7078514be2d191d` |

This document defines how Quizare will evolve into UPSHIFT by selectively integrating Primer's learning and practical-development capabilities. It is the proposed source of truth for the integration sequence. It does not authorise destructive migrations, production configuration changes, payment activation, or the removal of the Primer application.

---

## 0. Executive decision

### 0.1 The decision

**Build UPSHIFT directly on the existing Quizare repository.**

Quizare becomes the primary application, frontend shell, authentication foundation, trusted API and long-term product runtime. Primer remains the source of selected learning, project and competency capabilities until each capability has been migrated, verified and accepted inside Quizare.

The result should be one coherent product for the user:

- One product identity: UPSHIFT.
- One primary application and navigation.
- One primary account and canonical user identifier.
- One personal advancement profile and goal system.
- One Coach entry point.
- One learning experience.
- One practical project and portfolio experience.
- One assessment and challenge engine.
- One evidence record connecting activity to demonstrated capability and real-world outcomes.

The user must not experience three applications, three dashboards or three competing sets of progress indicators.

### 0.2 Product definition

UPSHIFT is a personal advancement platform for professionals and ambitious individuals. It helps users identify meaningful goals, develop valuable capabilities, apply what they learn, demonstrate what they can do, build professional influence and pursue opportunities.

Its product promise is:

> You bring the ambition. UPSHIFT helps you decide what matters, learn what you need, build useful things and make measurable progress.

The product is not primarily an online course catalogue, quiz application, generic chatbot, social network, CRM, freelancer marketplace or collection of AI agents. It may use capabilities from these categories, but its central unit of value is **verified progress towards a meaningful user outcome**.

### 0.3 Product architecture decision

| Responsibility | Primary source | Long-term responsibility |
|---|---|---|
| Application shell and navigation | Quizare | UPSHIFT application |
| Authentication and canonical user identity | Quizare | UPSHIFT identity foundation |
| Trusted API and backend runtime | Quizare | UPSHIFT modular backend |
| Assessments, question governance and competitions | Quizare | Assessment and challenge domain |
| Personal learning, lessons and curriculum | Primer | Learning domain inside Quizare |
| Practical projects and workbench | Primer | Project and portfolio domain inside Quizare |
| Learning history, revision and competency evidence | Primer | Unified learning/evidence domain inside Quizare |
| Personal advancement, goals and priorities | New | UPSHIFT advancement domain |
| Personal Coach | Evolved from Primer assistant | UPSHIFT intelligence domain |
| AI task execution | New, initially bounded | UPSHIFT workforce domain |

### 0.4 Non-negotiable principles

1. **Extend Quizare; do not rewrite it.** Preserve the existing assessment, question bank, competition, moderation, results, security and operations work.
2. **Integrate Primer selectively.** Reuse proven domain logic, content, components and tests. Do not transplant Primer's complete application shell or backend as a second application inside Quizare.
3. **Preserve user work.** Do not silently reset, overwrite, drop or fabricate learning history, notes, bookmarks, assessment records, project artifacts or evidence.
4. **One source of truth per domain.** Quizare owns competitive assessments. The integrated learning domain owns lessons and learning progress. The advancement domain owns goals and advancement plans.
5. **Use a modular monolith first.** Keep the existing Quizare frontend and trusted Node/TypeScript API. Do not introduce microservices, event brokers or a second production frontend as a prerequisite.
6. **Keep the server authoritative.** Authentication, ownership, role checks, assessment answers, scoring, AI approvals, evidence provenance and consequential operations must be validated server-side.
7. **Measure outcomes, not screen activity.** Lesson completion, quiz participation, AI usage and time spent are not equivalent to professional mastery or income.
8. **Ship a narrow complete journey.** The initial integrated product should make one advancement journey work from goal-setting through learning, practice, evidence and review before adding more studios or tools.

---

## 1. Source repository audit: what exists today

This section records the inspected source baseline. It distinguishes existing implementation from proposed UPSHIFT functionality.

### 1.1 Quizare baseline

The inspected Quizare repository already contains:

- React, TypeScript, Vite and Tailwind CSS application code.
- A Quizare application shell in **src/App.tsx**, navigation in **src/components/Navbar.tsx**, route mapping in **src/domain/app-routing.ts**, and shared application state in **src/services/QuizareContext.tsx**.
- Firebase Authentication in the browser and a trusted Express/TypeScript API in **backend/**.
- Authenticated, verified-user and role checks in backend middleware. The current application also gates an authenticated user with an incomplete phone number through profile completion; preserve this behaviour unless a separate product decision changes it.
- User profile provisioning and update routes in **backend/src/routes/me.ts**, with profile validation in **backend/src/domain/profile.ts**.
- Quiz and competition creation, discovery, registration, live attempts, answer submission, moderation, results and leaderboards.
- A reviewed master question library, question taxonomy and protected answer-key handling.
- Quiz progression records, rulesets, milestones and a server-side ledger in **backend/src/routes/progression.ts** and related domain modules.
- Role-restricted reviewer, moderator and administrator workspaces.
- Existing Firestore security rules, emulator tests, API tests, Playwright tests, build checks and operational documentation.
- A configurable brand layer in **src/config/brand.ts**.

Quizare's current UI route model includes home, discovery, quiz details, live arena, results, creator, review, dashboard, profile and admin views. Existing quiz URLs and privileged workspaces are production-critical compatibility surfaces and must not be casually renamed or removed.

**Preserve the existing Quizare assessment domain.** UPSHIFT should add learning and advancement around it, not replace the engine or weaken its integrity rules.

### 1.2 Primer baseline

The inspected Primer repository already contains substantially more than a basic microlearning reader.

Relevant learner-facing capabilities include:

- A structured curriculum and lesson catalogue.
- Typed lesson cards, examples, reflection prompts, knowledge checks and takeaways.
- A lesson player with resume and completion behaviour.
- Published learning collections and lessons, with editorial review and publication workflows.
- Bookmarks, private notes and learning preferences.
- Learning events, revision schedules, spaced review and adaptive-learning support.
- Professional learning tracks and a professional competency profile.
- Practical Workbench assignments and multi-step professional projects.
- Versioned project artifacts, dependencies between project steps and self-review rubrics.
- Case studies, concept connections and a lesson-scoped AI assistant.
- Content Studio, reviewer and administrator interfaces.
- Backup, validation, restore and IndexedDB concurrency/recovery tests.

Relevant source files include:

| Capability | Primer source files |
|---|---|
| Application shell and shared state | **src/App.tsx**, **src/context/LearningContext.tsx** |
| Home and curriculum experience | **src/components/home/HomeScreen.tsx**, **src/components/learn/LearnScreen.tsx**, **src/components/explore/ExploreScreen.tsx** |
| Lesson player | **src/components/player/LessonPlayerScreen.tsx**, **LessonSlideFrame.tsx**, **LessonCompletionPanel.tsx** |
| Learning content | **src/data/lessons.ts**, **caseStudies.ts**, **pillars.ts**, and release-specific lesson files |
| Learning profile | **src/services/learningProfileRepository.ts**, **learningProfileStartup.ts** |
| Learning events and history | **src/services/learningEventService.ts**, **learningEventJournal.ts** |
| Backup and recovery | **src/services/learningBackupService.ts**, **backupService.ts**, **profileRestoreCoordinator.ts**, **transactionalRecordStore.ts** |
| Adaptive learning | **src/services/adaptiveLearningService.ts**, **spacedRepetitionService.ts**, **recallPromptService.ts**, **lessonRecommendationService.ts** |
| Projects and Workbench | **src/components/practice/PracticalWorkbench.tsx**, **ProfessionalProjects.tsx**, **src/services/workbenchService.ts**, **src/data/workbenchProjects.ts**, **workbenchAssignments.ts** |
| Competency assessment | **src/components/practice/ProfessionalSkillsAssessment.tsx**, **src/components/learning/ProfessionalCompetencyProfile.tsx**, **LearningEvidenceMap.tsx** |
| Published learning | **src/components/learning/PublishedLearningLibrary.tsx**, **PublishedLearningProgressPanel.tsx** |
| Content operations | **server/contentStudio.ts**, **src/components/admin/ContentStudio.tsx**, **src/components/reviewer/ReviewerWorkspace.tsx** |
| Lesson-scoped AI | **server/learningAssistant.ts**, **src/components/player/LearningAssistant.tsx** |

Primer's product blueprint and learner-experience documentation are important migration references. They define expected learner behaviour, content publication boundaries, local-first persistence and security requirements.

### 1.3 Important facts about Primer's current persistence

Primer does not currently have one unified, cloud-synchronised learning record.

There are at least two distinct persistence paths:

1. The original built-in learning profile is stored locally using an IndexedDB transactional record store. Its profile includes lesson progress, preferences, events, notes, workbench entries and workbench project records.
2. Published-learning progress is stored separately in Primer's Firestore project in the **primerLearningProgress** collection. It is not the same store as the original IndexedDB profile.

The professional competency profile is currently a derived view of learning events. It must not be copied as though it were independently verified cloud data.

Primer's backup format, **LearningBackupV2**, and its validation logic are important migration assets. Existing backup validation must be used or deliberately adapted; do not create a second, weaker parser that silently repairs or discards learner work.

### 1.4 Duplicate functionality to consolidate

Primer also contains pharmacist quiz and weekly competition functionality, including its own competition, administration, payment and reviewer server modules.

Quizare already has a broader challenge/competition lifecycle with separate creator, reviewer and moderator responsibilities, trusted attempts, results and governance.

**UPSHIFT should have one competitive assessment engine: Quizare.**

Primer's competition-specific implementation should not be copied as a second live competition engine. Its question content, educational context and historical records may be assessed for migration. Existing Primer competition records must remain recoverable and must not be converted into official Quizare results without a verified mapping and explicit acceptance.

### 1.5 What the source audit does not establish

The repository audit does not prove:

- That all Primer user records have corresponding Quizare accounts.
- That two Firebase UIDs in separate projects represent the same person.
- That every Primer local learning profile has a complete event history.
- That all published lesson content has the rights and approvals needed for unrestricted UPSHIFT publication.
- That every Primer project or competency record is suitable for an externally visible portfolio.
- That all Primer competition/payment records can be mapped directly to Quizare's challenge model.
- That a full production data migration has been tested or approved.

These are explicit discovery and migration tasks, not assumptions.

---

## 2. Product experience and information architecture

### 2.1 Primary learner navigation

The ordinary UPSHIFT user should have four main destinations:

| Destination | Responsibility | Main source |
|---|---|---|
| **Today** | Personal advancement command centre, current objective, recommended next action and Coach entry point | New UPSHIFT domain |
| **Learn** | Curriculum, lessons, learning paths, revision and knowledge development | Primer |
| **Build** | Practical assignments, projects, workbench, deliverables and portfolio | Primer |
| **Challenges** | Practice assessments, professional challenges, competitions and verified results | Quizare |

The Coach should be accessible throughout the application. It does not need to become another large navigation destination.

Account settings, membership, privacy and data controls remain accessible from the account/profile area. Creator, reviewer, moderator and administrator workspaces remain protected operational destinations; they do not occupy the ordinary learner navigation.

### 2.2 Navigation rules

- The root route should become the UPSHIFT Today experience after the shell migration.
- Add stable routes for Learn and Build.
- Introduce a Challenges destination that reuses the existing Quizare discovery, quiz detail, live arena and result routes.
- Preserve existing quiz-specific URLs and deep links.
- Preserve direct access to creator, reviewer, moderator and administrator workflows for authorised users.
- Keep a compatibility path or redirect for the existing discovery route.
- Do not expose administrative tools merely because the public product navigation has changed.
- Lazy-load substantial screens so that adding Primer's learning experience does not require loading every domain on initial application entry.
- Keep the mobile primary navigation to four destinations, with Account and privileged workspaces outside it.

### 2.3 Today: the daily command centre

Today should answer one question first:

**What is the most valuable thing I should do next?**

The initial screen should contain only:

1. The user's current primary advancement objective.
2. One recommended next action, with a clear reason and estimated effort where known.
3. A concise progress indicator based on actual evidence.
4. A Coach entry point.
5. Pending work or approvals only when they require attention.
6. A small continuation link to the current lesson, project or challenge where relevant.

Do not recreate a wall of widgets. Learning streaks, leaderboard snippets, trending content, notifications and opportunity feeds should not displace the user's main priority.

### 2.4 Learn: preserve Primer's learning experience

The Learn destination should retain the qualities that made Primer useful:

- Short, focused lessons.
- Clear learning objectives and estimated duration.
- Multiple typed lesson-card formats.
- Practical examples and cases.
- Interactive knowledge checks with safe answer handling.
- Citations and source references.
- Resume, bookmarks and private notes.
- Learning paths and curriculum structure.
- Recall and spaced review where the feature is supported.
- Clear empty, loading, offline and error states.

The change is the relationship to the user's goal. A learning recommendation should explain why it is relevant to the user's current objective. The user should still be able to explore and learn independently.

### 2.5 Build: preserve practical application

Build should provide a clear path from understanding to producing something useful.

Initial capabilities should include:

- Guided professional projects.
- Workbench assignments.
- Multi-step deliverables.
- Draft and completed artifact states.
- Artifact version history.
- Rubric-based self-review.
- Dependencies between project steps.
- A portfolio view of selected outputs.
- Coach and AI assistance attached to a project when useful.

A completed project is not automatically proof of commercial success, professional qualification or independent mastery. The platform must distinguish a draft, a self-reviewed artifact, a mentor-reviewed artifact and an independently verified outcome.

### 2.6 Challenges: preserve Quizare

Challenges should use the current Quizare engine for:

- Challenge discovery and details.
- Free or otherwise approved participation flows.
- Timed or untimed assessments supported by the existing engine.
- Question creation and review.
- Competition governance.
- Registration and eligibility.
- Trusted live attempts and answer submission.
- Server-side scoring and verified results.
- Leaderboards and approved recognition.

Lesson-level checks may remain in the learning domain because they are part of lesson progression. Formal assessments and competitions must use Quizare's authoritative assessment lifecycle where appropriate. Do not create a third assessment engine.

---

## 3. Domain ownership and integration boundaries

### 3.1 Ownership table

| Domain | Owns | Must not own |
|---|---|---|
| Identity and account | Canonical user, sign-in, profile identity, account status and account linking | Learning mastery or competition scores |
| Advancement | Goals, plans, milestones, daily actions and outcome evidence | Quiz scoring or lesson content |
| Learning | Curriculum, published lessons, learning progress, notes, bookmarks and revision | Competitive registrations or official challenge rankings |
| Projects | Project templates, user project records, artifact versions and portfolio visibility | General user goals or AI conversations |
| Assessment/challenges | Question bank, assessment attempts, competition workflow, review, moderation, scoring and results | Lesson catalogue or generic portfolio artifacts |
| Coach | Conversation context, strategy proposals and recommendations | Directly changing protected records without domain APIs |
| AI workforce | Bounded task execution, work item state, outputs, approvals and logs | Autonomous ownership of the user's account or authority to bypass domain rules |
| Evidence | Normalised references to validated source events and approved outcomes | Replacing original learning, project or assessment records |

### 3.2 Keep one modular backend

Quizare's existing backend remains the application API and security boundary.

Add domains inside the existing backend as the integration becomes necessary. A proposed logical structure is:

~~~text
backend/src/
  app.ts
  middleware/
  routes/
    me.ts
    quizzes.ts
    attempts.ts
    results.ts
    progression.ts
    advancement.ts        # new
    learning.ts           # new
    projects.ts           # new
    coach.ts              # new
    ai-work-items.ts      # new, when needed
    ...
  domain/
    profile.ts
    quiz-lifecycle.ts
    progression.ts
    advancement/           # new
    learning/              # new
    projects/              # new
    evidence/              # new
    coach/                 # new
    ai-workforce/          # new, when needed
  repositories/
    ...
    advancement/           # new
    learning/              # new
    projects/              # new
~~~

This is a logical target, not a demand to move every existing route or domain file into new directories immediately. Keep the current paths stable unless a specific refactor has clear value and regression coverage.

The frontend can acquire similar domain boundaries incrementally:

~~~text
src/
  App.tsx
  components/                 # existing shared components and protected workspaces
  features/
    today/                     # new
    advancement/               # new
    learning/                  # selectively integrated from Primer
    projects/                  # selectively integrated from Primer
    challenges/                # Quizare challenge experience
    coach/                     # new, evolved from Primer assistant
  services/
    QuizareContext.tsx          # existing context during migration
    quizareApi.ts               # existing API client during migration
    learningApi.ts              # new
    advancementApi.ts           # new
    coachApi.ts                 # new
~~~

Do not turn the existing global Quizare context into a container for every learning, project, AI and portfolio record. Keep domain state close to the relevant feature and use explicit API/service contracts.

### 3.3 No second application shell

Do not copy Primer's **src/App.tsx**, **Header.tsx**, **BottomNav.tsx** or complete **LearningContext.tsx** into Quizare.

Instead:

- Port the lesson player and required learner components as feature modules.
- Adapt navigation calls to Quizare's route system.
- Replace Primer-specific context dependencies with narrow hooks or services.
- Keep a single global application shell and notification/error boundary.
- Reuse Quizare authentication state and authenticated API client.
- Preserve keyboard, screen-reader, responsive and accessibility behaviour from both products.

### 3.4 No second identity or role system

Quizare's Firebase Auth project and trusted API are the target identity foundation.

Primer's profile and scoped permissions are a source of historical context, not a reason to introduce a second live role system.

New UPSHIFT permissions should be feature-scoped and least-privilege. Do not convert a Primer administrator, reviewer or pharmacist role into Quizare's global ADMIN role automatically.

Existing Quizare role checks and competition-specific role requirements must remain valid.

### 3.5 Dependency and design-system integration

The inspected package manifests show that both applications use React 19, Vite 8, TypeScript 7 and Tailwind CSS 4, which makes selective component integration more practical. Their Firebase SDK versions are not identical: the inspected Primer manifest uses Firebase JS SDK 12.x and Firebase Admin 13.x, while Quizare's inspected root manifest uses Firebase JS SDK 13.x and Firebase Admin 14.x.

Integration rules:

- Keep Quizare's package manifest and lockfile as the starting point.
- Do not copy Primer's package.json or lockfile over Quizare's.
- Port source modules and tests, then add or reconcile dependencies deliberately.
- Check Firebase Admin and browser SDK API compatibility against Quizare's existing versions before adapting Primer server modules.
- Avoid introducing duplicate React, router, animation, icon or state-management packages.
- Translate Primer's visual tokens and components into Quizare's design system rather than loading both complete themes.
- Keep feature code lazy-loaded where appropriate so the larger learning surface does not make the Today route unnecessarily heavy.

Do not use dependency upgrades as an unrelated cleanup opportunity during the integration.

---

## 4. Identity, Firebase and data migration

This is the highest-risk integration area. Treat it as a dedicated project with its own dry-run, validation, rollback and acceptance gates.

### 4.1 Current Firebase boundary

The inspected source configurations identify different Firebase projects:

| Application | Firebase project | Database boundary |
|---|---|---|
| Quizare | **quizare-prod** | Default Firestore database; Quizare documentation identifies europe-west3 |
| Primer | **smash-jamb-prod** | Default Firestore database; Primer documentation identifies europe-west1 and explicitly notes the project is shared with Smash JAMB |

The projects have separate Firebase Authentication user namespaces and separate Firestore data. A Firebase UID from one project must not be treated as a UID in the other project.

**Do not deploy Quizare rules, Primer rules, indexes or migrations to the wrong Firebase project. Do not replace Smash JAMB's rules or indexes.**

### 4.2 Canonical identity target

For the first UPSHIFT release, use the existing Quizare Firebase Authentication identity as the canonical user identity.

- Canonical user ID: the authenticated Quizare UID.
- Canonical profile: the existing Quizare user profile, extended through controlled domain-specific records.
- Canonical auth token: the Quizare Firebase ID token verified by Quizare's trusted API.
- Canonical user-owned data: stored under or explicitly associated with the canonical Quizare UID.
- Primer UID: retained as a legacy source identifier and linked to a canonical Quizare UID only after account ownership has been verified.

Do not create a new identity provider or migrate all Quizare users to another Firebase project in this integration.

### 4.3 Account linking rules

Matching email addresses is not enough to merge accounts.

The migration flow must require proof that the person controls both accounts where both exist:

1. The person signs into UPSHIFT with their Quizare account.
2. The person chooses to import or link their existing Primer account.
3. The migration flow obtains fresh proof of control of the Primer account through a secure Primer-side flow or an equivalent reviewed verification process.
4. The system creates a unique legacy identity link between the Primer Firebase project/UID and the canonical Quizare UID.
5. The system records the link, consent, time, source and migration job ID.
6. Duplicate or conflicting links are rejected and sent for manual support review.

A user who only has a Primer account must not be silently assigned an unrelated Quizare account. Provide an explicit account-creation and linking path.

Do not pass a Quizare ID token to the Primer API and assume it can verify it. The two backends trust different Firebase projects. If a temporary server-to-server migration/read path is required, establish explicit service authentication and restricted permissions.

### 4.4 Proposed identity mapping

Create a server-owned mapping record, for example:

- **legacy_identity_links/{linkId}**
  - canonicalUid
  - sourceSystem
  - sourceFirebaseProjectId
  - sourceUid
  - verificationMethod
  - verifiedAt
  - linkedAt
  - migrationJobId
  - linkStatus
  - schemaVersion

The link ID must be deterministic or otherwise unique for the source project and source UID. Enforce uniqueness in server logic and transactions.

The client must never be allowed to write or change this mapping directly.

### 4.5 Data migration strategy

Use a staged migration, not an unverified dual-write design.

**Stage A — Inventory and export**

- Inventory Primer users, content collections, published lessons, revisions, reviews, published-learning progress, roles and any other relevant records.
- Inventory the Quizare target collections and existing users before choosing target IDs.
- Produce aggregate counts and data-quality reports without exposing personal data unnecessarily.
- Export Primer server-side records with read-only source credentials.
- Use Primer's validated LearningBackupV2 export path for local IndexedDB learning profiles.
- Preserve original IDs, source project, source collection, timestamps, schema versions and provenance.
- Record incomplete event-history warnings rather than guessing missing history.

**Stage B — Account linking**

- Establish the verified legacy identity link.
- Resolve duplicate accounts and unlinked records.
- Do not use an email-only join.
- Do not automatically copy privileged role assignments or custom claims.

**Stage C — Transform and import**

- Run a dry-run that reports records to create, update, skip or quarantine.
- Write to new, clearly namespaced UPSHIFT collections in **quizare-prod**.
- Make the importer idempotent. Re-running the same migration must not duplicate records.
- Record source IDs and migration job IDs on imported records.
- Preserve authored content revisions and references.
- Preserve project artifact versions and their dependency links.
- Preserve note and bookmark ownership.
- Import learning events using their stable event IDs. If the same event ID has conflicting content, quarantine it rather than choosing a winner.
- Recompute derived competency views from accepted evidence after import.
- Keep historical data clearly labelled as imported.

**Stage D — Verify**

- Compare source and target record counts by category.
- Compare per-user lesson, note, bookmark, event and project counts.
- Sample records and compare their canonical content.
- Verify artifact version order and project-step dependencies.
- Verify that completed lessons and workbench projects remain resumable.
- Verify that private notes and profile information are visible only to their owner.
- Verify that no answer keys, reviewer data, payment details or administrative records became learner-readable.
- Recompute competency summaries from accepted events and compare them with the source-derived view where possible.
- Store a signed-off migration report.

**Stage E — Cut over and retain rollback**

- Enable the integrated Quizare/UPSHIFT path only after the required acceptance gates pass.
- Keep Primer operational in a read-only or explicitly supported transition mode while the cutover is verified.
- Keep source exports and backups under controlled retention.
- Do not delete Primer records or disable its production project as part of the initial integration.
- Define a rollback procedure that returns users to the previous supported experience without discarding new work created after cutover.

### 4.6 Data classification and target mapping

| Primer source | UPSHIFT target | Migration treatment |
|---|---|---|
| primerUserProfiles | Existing Quizare users plus advancement profile where appropriate | Map identity; merge only approved profile fields |
| primerUserRoles | UPSHIFT scoped permissions | Review and re-provision; never bulk-promote |
| primerContentCollections | learning collections | Preserve IDs/source IDs, publication state and access scope |
| primerCurriculumNodes | learning curriculum nodes | Preserve hierarchy and order |
| primerLessons / primerPublishedLessons | learning lessons and published snapshots | Preserve versions, citations, status and published content |
| primerContentRevisions | learning revisions | Preserve immutable history |
| primerContentReviews | learning reviews | Preserve reviewer and decision history with restricted access |
| primerLearningProgress | learning progress | Map legacy UID to canonical UID and preserve lesson/version reference |
| IndexedDB LearningProfile | learning profile records, events, notes, bookmarks and project records | Import from validated user backup |
| application_attempted and related learning events | learning events and competency evidence | Validate, deduplicate by stable event ID and recompute derived profiles |
| workbenchProjects / workbenchEntries | project records and artifacts | Preserve versions, rubrics, timestamps and dependencies |
| Primer weekly quiz/competition records | Archived historical records or reviewed challenge mappings | Do not fabricate Quizare attempts, rankings, payments or official results |

Exact target schemas and transformations must be finalised after the Stage A inventory. A target record must preserve its source identity and provenance so that a future audit can explain where it came from.

### 4.7 Local-first user data migration

Primer's IndexedDB profile is a specific data-migration risk because browser storage is origin-scoped. A new UPSHIFT deployment cannot assume that it can read the user's existing Primer IndexedDB database.

Use one of these explicit, tested transfer mechanisms:

- A user-triggered export from Primer and validated import into UPSHIFT; or
- A secure migration bridge at the existing Primer origin that reads the profile locally and transfers it to an authenticated, approved migration endpoint after the user proves control of both accounts.

The first approach is the safer initial fallback. The second may reduce user friction, but must be separately reviewed for authentication, origin, consent, retries and failure recovery.

The migration interface must:

- Preview what will be imported.
- Validate the backup without mutating it.
- Display warnings about unavailable or incomplete event history.
- Avoid importing data into the wrong account.
- Be retryable and idempotent.
- Preserve the original source backup.
- Show a clear success/failure report.
- Never silently discard malformed records.

Do not claim complete learning-history synchronisation until both original IndexedDB records and published-learning cloud progress have been reconciled.

---

## 5. Proposed UPSHIFT data model

The following are proposed new domains and collections. They do not exist merely because they are documented here. Final schemas, indexes, security rules and API contracts must be reviewed before implementation.

Use the canonical Quizare UID as the owner key.

### 5.1 Advancement profile

**advancement_profiles/{uid}**

Purpose: private, evolving understanding of the user's ambitions, capabilities, context and constraints.

Suggested fields:

- uid
- schemaVersion
- professionalIdentity: profession, role, industry, experience level
- selfReportedSkills
- verifiedCapabilities (references to evidence, not free-form claims)
- interests
- ambitions
- availableTime
- resourceConstraints
- preferredWorkingStyle
- communicationPreferences
- currentPrimaryGoalId
- profileCompleteness
- lastReviewedAt
- createdAt
- updatedAt

Do not store unnecessary sensitive details. Treat income, health, family and other personal circumstances as optional and sensitive. Collect them only where there is a clear purpose and user consent.

Every AI-generated profile inference must be labelled as an inference with a confidence/confirmation state. Users must be able to inspect, correct and remove information.

### 5.2 Goals and plans

**advancement_goals/{goalId}**

Suggested fields:

- uid
- title
- description
- category
- desiredOutcome
- baseline
- target
- measurementMethod
- targetDate
- constraints
- priority
- status: draft, active, paused, achieved, abandoned
- source: user_created or coach_proposed
- createdAt
- updatedAt

Enforce one primary active advancement goal per user initially. Secondary goals may exist, but the Coach should help the user prioritise rather than create unlimited simultaneous plans.

**advancement_plans/{planId}**

Suggested fields:

- uid
- goalId
- version
- strategySummary
- assumptions
- milestones
- weeklyFocus
- recommendedLearningRefs
- recommendedProjectRefs
- recommendedChallengeRefs
- approvalStatus
- approvedAt
- supersedesPlanId
- createdAt

Plan changes must create a new version or an auditable revision. Do not silently rewrite a plan that the user has already approved.

### 5.3 Actions and milestones

**advancement_actions/{actionId}**

Suggested fields:

- uid
- goalId
- planId
- planVersion
- title
- description
- actionType: learn, practise, build, challenge, publish, research, outreach, review
- linkedResource: sourceSystem, resourceType and resourceId
- status: suggested, accepted, in_progress, completed, skipped, blocked
- scheduledDate
- completedAt
- completionEvidenceRefs
- createdAt
- updatedAt

**advancement_milestones/{milestoneId}**

Suggested fields:

- uid
- goalId
- title
- successCriteria
- dueDate
- status
- evidenceRefs
- achievedAt

Do not copy a lesson, project or quiz record into an action. Link to its authoritative record.

### 5.4 Evidence and outcome records

**advancement_evidence/{evidenceId}**

Suggested fields:

- uid
- evidenceType
- sourceSystem: quizare, learning, project, coach, user_reported, external
- sourceRecordId
- sourceVersion
- evidenceSummary
- artifactRef
- verificationLevel: self_reported, system_recorded, rubric_reviewed, independently_verified
- verifiedBy
- verifiedAt
- createdAt

The evidence record is a pointer and an evaluation of provenance. The source record remains authoritative.

A lesson completion is evidence of lesson completion, not automatic proof of mastery. A self-reviewed project is not an independently verified project. A user-reported sale is not a payment-provider-verified transaction.

### 5.5 Unified event contract

**advancement_events/{eventId}**

Use an append-only, versioned event contract for meaningful activity.

Suggested envelope:

~~~json
{
  "eventId": "stable-source-event-id",
  "schemaVersion": 1,
  "uid": "canonical-quizare-uid",
  "sourceSystem": "learning",
  "sourceRecordId": "source-record-id",
  "eventType": "learning.lesson.completed",
  "occurredAt": "2026-12-01T10:00:00.000Z",
  "receivedAt": "server timestamp",
  "provenance": "system_recorded",
  "payload": {}
}
~~~

Initial event types may include:

- learning.lesson.completed
- learning.knowledge_check.passed
- learning.revision.recorded
- learning.skill.assessed
- project.artifact.submitted
- project.artifact.reviewed
- challenge.attempt.completed
- challenge.result.finalized
- advancement.action.completed
- advancement.milestone.achieved
- opportunity.recorded
- revenue.recorded

Use stable IDs, ownership validation, schema validation and idempotent writes. Replaying the same valid event must not create another achievement or inflate progress. A reused event ID with different content must be surfaced as a conflict.

Never accept a browser-supplied claim that a challenge result is final or that revenue has been earned. Validate such claims against the authoritative source or label them as self-reported.

### 5.6 Learning and project data

Create a dedicated learning domain in Quizare. Initial target collection names may include:

- learning_collections
- learning_curriculum_nodes
- learning_lessons
- learning_lesson_revisions
- learning_published_lessons
- learning_content_reviews
- learning_progress
- learning_notes
- learning_bookmarks
- learning_events

The final collection structure should follow actual query and ownership requirements rather than blindly reproducing every Primer collection.

For projects, consider:

- professional_project_templates
- user_projects
- project_artifacts
- project_reviews

Project artifacts need version identifiers and explicit dependency snapshots. Preserve Primer's existing invariant that changing an earlier artifact can make a later artifact stale. Do not flatten the version history into one text field.

### 5.7 Coach and AI work items

When the Coach is introduced, use separate records:

- coach_conversations/{conversationId}
- coach_conversations/{conversationId}/messages/{messageId}
- ai_work_items/{workItemId}
- ai_approvals/{approvalId}
- ai_artifacts/{artifactId}, where a metadata record is useful and the actual file is stored in controlled object storage

Conversation history and AI-generated deliverables must have explicit ownership, access controls, retention and deletion behaviour.

Do not put every conversation message or generated document into the public user profile.

### 5.8 Do not overload Quizare progression

Quizare already has a progression domain with accounts, a ledger, rulesets and milestones driven by quiz/competition activity.

That system should remain responsible for its existing configured progression behaviour.

UPSHIFT advancement is different. It must track learning, projects, capabilities, influence, opportunities and real-world outcomes. Do not use quiz points, levels or leaderboards as a substitute for professional advancement.

---

## 6. Learning integration: exact scope

### 6.1 First capabilities to port

The first integration should include:

1. Core lesson types and the lesson player.
2. Lesson catalogue and learning paths.
3. Resume and completion behaviour.
4. Knowledge checks with protected answer handling.
5. Bookmarks and notes.
6. Learning-event validation and stable event IDs.
7. Existing learning profile backup/import.
8. Basic progress and revision views.

This creates a useful learning product without porting every administrative or adaptive-learning subsystem at once.

### 6.2 Second wave

After the first learner journey is stable, integrate:

- Published collections and content discovery.
- Content Studio and editorial review, adapted to Quizare's backend and permission model.
- Spaced review and adaptive recommendations.
- Case studies and concept connections.
- Professional competency assessment and evidence map.
- Additional learning paths and release-specific curriculum.
- Offline lesson support and robust progress synchronisation.

### 6.3 Content migration requirements

- Preserve the Primer lesson IDs as source IDs.
- Preserve content references, citations, authorship, publication status and review history.
- Preserve content versions. Published content must not be silently rewritten by an import.
- Retain a distinction between built-in source-controlled curriculum and editorially managed published content.
- Validate all lesson-card types before rendering.
- Keep answer keys and correct-answer explanations on the trusted server where the lesson design requires server-side checking.
- Never expose protected answer fields in client payloads or browser caches.
- Preserve accessibility and mobile reading behaviour.
- Check image ownership, source licences and any embedded third-party material before publication in UPSHIFT.

### 6.4 Learning progress semantics

The integrated learning system must distinguish:

- Not started.
- In progress.
- Completed.
- Knowledge check passed.
- Revision due.
- Revision completed.
- Skill assessed.
- Practical work submitted.
- Practical work reviewed.

Do not infer mastery from time spent, lesson opening, a single correct multiple-choice answer or a completed course badge.

---

## 7. Build integration: projects and portfolio

### 7.1 What to reuse from Primer

Prioritise the validated project and workbench domain:

- Project templates in **src/data/workbenchProjects.ts**.
- Assignment definitions in **src/data/workbenchAssignments.ts**.
- Record types and validators in **src/services/workbenchService.ts**.
- Multi-step project experience in **src/components/practice/ProfessionalProjects.tsx**.
- Practical workbench UI in **src/components/practice/PracticalWorkbench.tsx**.
- Existing project progress views and tests.

Reuse its version/dependency logic rather than building a simpler system that loses history.

### 7.2 Project lifecycle

Initial lifecycle:

1. A user opens a project recommended by the Coach or chooses one from Build.
2. The project shows its purpose, expected deliverables, steps and evaluation rubric.
3. The user works on one step at a time.
4. Drafts are saved without claiming completion.
5. The user submits an artifact as completed.
6. The user performs a self-review.
7. A mentor/reviewer assessment may be added later where the programme supports it.
8. The project record retains artifact versions and step dependencies.
9. The user chooses whether an appropriate artifact can appear in their portfolio.

### 7.3 Portfolio controls

- Portfolio visibility must be private by default.
- Users select which artifacts to share.
- Private notes and sensitive project context must not be exposed.
- Public artifacts need a clear provenance label.
- AI-assisted work must be labelled where material.
- Self-reviewed work must not be presented as independently verified.
- Users must be able to remove or replace a public artifact without destroying the private historical record.

### 7.4 First project catalogue

Do not launch a huge project marketplace. Start with a small curated set that maps to the initial advancement journey.

Examples may include:

- Build an AI-assisted research workflow.
- Produce a defensible professional decision brief.
- Develop a professional service offer.
- Build a practical operational improvement proposal.
- Create a professional portfolio case study.

These are initial content directions, not a requirement to add all projects before launch.

---

## 8. Assessment and challenge integration

### 8.1 Keep Quizare as the only competition engine

Preserve the current Quizare domains and workflows for:

- Question authoring and review.
- Question-bank provenance and versioning.
- Creator/reviewer/moderator separation.
- Registration and eligibility.
- Timed attempts and answer submission.
- FairPlay signals and moderation.
- Server-authoritative scoring.
- Results finalisation and publication.
- Existing progression rules and governance.

### 8.2 Connect assessment to advancement through evidence

When Quizare finalises a valid result, it may emit a server-validated event referencing:

- Canonical user ID.
- Quiz/challenge ID.
- Attempt ID.
- Final result ID.
- Result status.
- Scoring/ruleset version.
- Finalised timestamp.

The advancement domain can use that reference to update an appropriate goal or capability record.

Do not copy answer payloads or protected keys into advancement records.

### 8.3 Separate practice from official results

The user interface and evidence model must distinguish:

- Lesson knowledge checks.
- Self-paced practice quizzes.
- Formal assessments.
- Official competitions.
- Provisional results.
- Finalised and published results.

Only the relevant authoritative source should label a result official or final.

Quizare participation and results do not automatically confer a professional licence, qualification, regulatory status or accredited CPD credit. Keep existing product safeguards and public wording.

### 8.4 Primer competition retirement

Quizare's current README states that real payment and prize-disbursement functionality is not active in the current application. Rebranding and integrating Primer must not accidentally change those release gates, enable a real payment provider, or imply that users can make real charges or receive payouts. Any future subscription or payment work must be a separately reviewed commercial release.

Before retiring Primer's competition UI/runtime:

- Inventory every Primer competition route and collection.
- Identify any unique pharmacist-programme configuration or question content worth retaining.
- Map eligible historical participants and attempts.
- Determine whether historical payment, eligibility and result records have regulatory or support retention requirements.
- Decide whether historical records should be archived, imported as historical evidence or remain accessible through a read-only Primer archive.
- Verify that the Quizare replacement supports the required user journey and governance rules.

Do not import Primer's weekly quiz records into Quizare's official challenge collections unless a field-by-field mapping and integrity review passes.

---

## 9. Personal Coach

### 9.1 Evolve the existing Primer assistant; do not create a generic chatbot

Primer's current lesson-scoped assistant provides useful foundations:

- Lesson and card context.
- Relevant concept definitions.
- Connected case studies.
- Lesson citations.
- Bounded conversation history.
- Validated request/response structures.
- Server-side model invocation.

However, it is not yet a persistent personal advancement Coach. The source configuration also keeps the learning assistant disabled by default.

Port and adapt the relevant context-building and validation logic into a central Quizare Coach domain. Do not simply rename the component and expose the existing lesson-only assistant as a complete Coach.

### 9.2 Four Coach modes

| Mode | Responsibility |
|---|---|
| Ask | Explain concepts, answer questions and clarify decisions |
| Plan | Help define outcomes, evaluate options and propose a strategy |
| Learn | Teach, guide practice and explain relevant learning material |
| Review | Examine work, evidence and outcomes; recommend adjustments |

The Coach must have access only to the user's authorised data and the domain services it needs.

### 9.3 Coach behaviour

The Coach should:

- Understand the user's stated ambitions and constraints.
- Ask for missing information when it materially affects a recommendation.
- Separate known facts, user statements, assumptions and AI inferences.
- Recommend a small number of priorities.
- Explain why an action matters.
- Link directly to relevant lessons, projects and challenges.
- Challenge unrealistic or conflicting plans respectfully.
- Review outcomes and adapt the plan.
- Avoid promising income, followers, clients, employment or success.

It should not create an endless list of goals and tasks just to appear useful.

### 9.4 Coach execution boundary

The Coach proposes; domain services validate; the user approves when required; workers execute; the system records the result.

The Coach must not write directly to protected Firestore collections or bypass Quizare's existing APIs and role checks.

---

## 10. Initial AI Workforce

### 10.1 Begin with three bounded workers

Do not launch six independent chatbots or a general-purpose autonomous agent framework.

Start with three worker responsibilities:

| Worker | Initial tasks |
|---|---|
| Research Worker | Research a market, profession, customer segment, opportunity or topic; return a structured report with sources and caveats |
| Creation Worker | Draft a research brief, proposal, content outline, professional offer, presentation or project deliverable |
| Review Worker | Review a user artifact against a defined rubric, identify gaps and recommend changes |

These are task types within one coordinated execution system, not separate products or independent personalities.

### 10.2 Work-item lifecycle

~~~text
proposed
  -> validated
  -> queued
  -> running
  -> needs_user_approval (when applicable)
  -> completed

Alternative terminal states:
  failed
  cancelled
  expired
~~~

Each work item should have:

- Owner UID.
- Work type.
- User objective or project reference.
- Validated input references.
- Model/provider and model version where available.
- Allowed tools.
- Budget and usage limits.
- Status and timestamps.
- Output/artifact references.
- Error classification.
- Approval record where required.

### 10.3 Permission boundaries

The first workers may research, draft and analyse. They must not autonomously:

- Publish social content.
- Send emails or outreach.
- Contact potential customers.
- Purchase products or services.
- Move money or make payments.
- Change account permissions.
- Alter official assessment results.
- Submit or approve professional credentials.
- Publish portfolio artifacts on the user's behalf.

Any later external action requires an explicit tool permission, a clear approval surface, an audit trail and a revocation mechanism.

### 10.4 Cost and reliability controls

- Use the existing model-provider integration as a starting point, but introduce a small provider abstraction before the Coach becomes central.
- Keep provider keys server-side.
- Route simpler tasks to less expensive models when quality permits.
- Bound prompt size, history, output size, retries, timeouts and per-user usage.
- Record usage and task outcomes.
- Use queues/background jobs only when task duration or retry requirements justify them.
- Make task retries idempotent.
- Never claim an AI task succeeded until its persisted result is available.

---

## 11. API and integration contracts

The following endpoints are proposed. They are not assertions that the routes already exist.

Keep the existing Quizare endpoint contracts stable. Add new route groups incrementally.

### 11.1 Advancement API

| Method | Proposed path | Purpose |
|---|---|---|
| GET | /v1/advancement/profile | Retrieve current user's advancement profile |
| PUT | /v1/advancement/profile | Update validated user-owned profile fields |
| GET | /v1/advancement/goals | List the current user's goals |
| POST | /v1/advancement/goals | Create a goal |
| GET | /v1/advancement/goals/:goalId | Retrieve one owned goal |
| PATCH | /v1/advancement/goals/:goalId | Update allowed goal fields |
| POST | /v1/advancement/goals/:goalId/activate | Activate a goal subject to one-primary-goal rule |
| GET | /v1/advancement/today | Return the prioritised Today view |
| GET | /v1/advancement/actions | List actions for the current user |
| POST | /v1/advancement/actions/:actionId/complete | Complete an action with validated evidence |

### 11.2 Learning API

| Method | Proposed path | Purpose |
|---|---|---|
| GET | /v1/learning/catalog | Discover published learning content |
| GET | /v1/learning/lessons/:lessonId | Retrieve a published lesson snapshot |
| GET | /v1/learning/paths | Discover learning paths |
| GET | /v1/learning/progress | Retrieve current user's learning progress |
| PUT | /v1/learning/progress/:lessonId | Save progress/resume position |
| POST | /v1/learning/lessons/:lessonId/answer | Validate a protected lesson knowledge-check answer |
| GET | /v1/learning/bookmarks | Retrieve bookmarks |
| PUT | /v1/learning/bookmarks/:lessonId | Add/remove bookmark |
| GET | /v1/learning/notes | Retrieve private notes |
| POST | /v1/learning/notes | Create a private note |
| PATCH | /v1/learning/notes/:noteId | Update an owned note |

The exact contract should accommodate offline/local-first operations without turning the server into an unvalidated mirror of browser state.

### 11.3 Projects API

| Method | Proposed path | Purpose |
|---|---|---|
| GET | /v1/projects | List the current user's projects |
| GET | /v1/projects/templates | Discover published project templates |
| POST | /v1/projects | Start a project |
| GET | /v1/projects/:projectId | Retrieve an owned project |
| POST | /v1/projects/:projectId/artifacts | Save a new artifact version |
| POST | /v1/projects/:projectId/submit | Submit project/artifact for review or completion |
| POST | /v1/projects/:projectId/portfolio | Set approved portfolio visibility |

### 11.4 Coach and workforce API

| Method | Proposed path | Purpose |
|---|---|---|
| POST | /v1/coach/conversations | Start a Coach conversation |
| GET | /v1/coach/conversations | List the current user's conversations |
| GET | /v1/coach/conversations/:id | Retrieve an owned conversation |
| POST | /v1/coach/conversations/:id/messages | Submit a user message and receive a validated Coach response |
| POST | /v1/ai-work-items | Create an approved bounded task |
| GET | /v1/ai-work-items | List the current user's work items |
| GET | /v1/ai-work-items/:id | Retrieve status and output for an owned work item |
| POST | /v1/ai-work-items/:id/approve | Approve a specific proposed action or output |
| POST | /v1/ai-work-items/:id/cancel | Cancel a cancellable task |

### 11.5 Event contract

Internal domain events should be written through trusted server operations. Do not create a general endpoint that lets a client claim arbitrary events such as challenge results, revenue earned or externally verified skill acquisition.

Events should be derived from the authoritative domain operation or validated against its record.

---

## 12. Security, privacy and permissions

### 12.1 Preserve Quizare security invariants

Every integration must preserve:

- Firebase ID-token verification in the trusted API.
- Verified-email requirements where the existing workflow requires them.
- Server-side ownership checks.
- Role-specific permissions.
- Default-deny Firestore rules.
- Server-only writes for protected records.
- Separation of public challenge data and answer keys.
- Independent review and moderation.
- Audit records for privileged actions.
- Generic client-facing errors where appropriate.
- Rate limiting, bounded payloads and exact allowed origins.

### 12.2 Firestore rules

New UPSHIFT collections must be added through a reviewed change to the existing Quizare rules and schema documentation.

- Keep the default-deny baseline.
- Prefer trusted API access for advancement, Coach, AI work items, private learning records, project artifacts and sensitive profile data.
- Do not add broad client reads/writes to make imported Primer components function.
- Do not deploy a replacement ruleset that omits existing Quizare matches.
- Do not deploy changes to **smash-jamb-prod** as part of the UPSHIFT integration.
- Add emulator tests for every new collection and access pattern before deployment.

### 12.3 Privacy and memory

Users must be able to:

- Inspect and correct their advancement profile.
- See what information the Coach is using.
- Distinguish saved facts from AI inferences.
- Control what is retained as personal context.
- Export their relevant account data.
- Request account/data deletion through a documented process.
- Revoke connected-tool permissions.

Do not treat every conversation as permanent memory. Only persist selected, useful context under explicit product rules. Sensitive data must not be stored merely because it appeared in a chat.

### 12.4 Portfolio privacy

Private project artifacts and learning notes remain private by default. A separate, explicit action is required to publish or share a portfolio item.

### 12.5 AI trust

AI content is not automatically accurate, reviewed or independently verified. Research output must retain source references and caveats. Review output must identify the rubric applied. The user must be able to inspect and edit generated artifacts.

---

## 13. Product scope: what is included and excluded

### 13.1 Initial UPSHIFT release

The first usable integrated release should include:

- UPSHIFT product identity and unified navigation.
- Existing Quizare account and challenge experience.
- Personal advancement profile.
- One primary active goal.
- Coach-proposed, user-approved advancement plan.
- Today command centre.
- Primer lesson player and a curated learning catalogue.
- Resume and basic learning progress.
- A small collection of practical projects using Primer's workbench model.
- Verified Quizare challenge results linked to advancement evidence.
- Basic evidence/progress review.
- A lesson-aware Coach foundation, expanded only after its trust and cost controls are in place.

### 13.2 Deliberately deferred

Do not build these as part of the first integration:

- Public social network or unrestricted direct messaging.
- Job board or freelancer marketplace.
- Full CRM or sales pipeline.
- Autonomous social media publishing.
- Autonomous outreach to customers.
- Six or more separately presented AI agents.
- Complex autonomous multi-app workflows.
- A video course platform.
- A large habit/streak/gamification system.
- A second quiz/competition engine.
- A new payment/prize platform.
- A complex organisation/LMS product.
- A full institutional marketplace.
- Microservices and event streaming infrastructure.

### 13.3 Income and influence features

Income and influence are important product outcomes, but they should be introduced as simple guided workflows after the core learning/build/evidence loop works.

First versions may support:

- Content strategy and draft preparation.
- Personal brand positioning.
- Offer development.
- Customer and market research.
- Proposal creation.
- Opportunity records.
- User-reported commercial outcomes, clearly labelled as such.

Do not build a public marketplace, full CRM or automated social distribution system just to support the initial commercial journey.

Do not promise users that UPSHIFT will generate income, clients, followers or employment.

---

## 14. Implementation roadmap and acceptance gates

Each phase must be a separately testable delivery. A phase is not complete because files have been copied or a screen renders.

### Phase 0 — Integration baseline and contract freeze

**Objective:** Establish exact source-to-target scope and protect both applications.

Work:

- Record both repository SHAs and deployment/runtime assumptions.
- Run and retain Quizare's current quality gates.
- Run and retain relevant Primer learning, IndexedDB, backup, workbench and E2E tests.
- Inventory Primer collections and user-owned local data.
- Inventory Quizare collections, user profiles and role claims.
- Produce the duplicate-functionality and data-mapping matrices.
- Confirm the first user journey and initial content set.
- Confirm the cutover and rollback approach.

Acceptance:

- No production data changed.
- A complete migration inventory exists.
- Every proposed imported record category has an owner, source, target and validation rule.
- Existing test baselines are recorded.
- No unresolved decision is hidden behind an implementation assumption.

### Phase 1 — UPSHIFT application foundation

**Objective:** Evolve Quizare's shell without disturbing its assessment engine.

Work:

- Update the configurable brand metadata and user-facing product identity.
- Introduce the four-destination navigation.
- Make Today the root experience.
- Add Learn and Build route boundaries.
- Map Challenges to existing Quizare routes.
- Preserve all existing quiz deep links and protected workspaces.
- Keep existing authentication and role checks.
- Establish a consistent design-token bridge; do not blindly transplant Primer's CSS/theme.

Acceptance:

- Public discovery still works.
- Sign-in, verification and account recovery still work.
- Creator, reviewer, moderator and administrator access still works.
- Existing quiz detail, live arena and result URLs remain valid.
- Mobile navigation is usable and accessible.
- No new destination is a dead-end or placeholder control.
- Existing Quizare quality gates pass.

### Phase 2 — Advancement foundation

**Objective:** Make UPSHIFT understand the user's primary goal and next action.

Work:

- Add advancement profile domain and API.
- Add goal and plan records.
- Implement the one-primary-active-goal rule.
- Add user confirmation/editing of Coach-proposed information.
- Build Today with one recommended action and relevant context.
- Add a basic evidence-reference model.

Acceptance:

- A new user can create and edit their profile.
- A user can create, pause and complete a goal through validated lifecycle transitions.
- Multiple active primary goals cannot be created accidentally.
- A plan is versioned and requires user approval before becoming active.
- Today does not invent progress or show fabricated recommendations.
- Private profile data is inaccessible to other users.

### Phase 3 — Primer learning foundation

**Objective:** Bring the first useful Primer learning journey into Quizare.

Work:

- Port/adapt lesson types and validators.
- Port/adapt lesson player and required learner components.
- Import a curated initial set of lessons and their source references.
- Add curriculum/learning-path discovery.
- Add resume, basic progress, bookmarks and notes.
- Add protected knowledge-check answer handling.
- Link learning resources to advancement actions.

Acceptance:

- Users can discover and open a published lesson.
- All supported lesson-card types render correctly.
- Knowledge-check answers cannot be extracted from client payloads or caches.
- Progress resumes after refresh and sign-in.
- Bookmarks and notes belong to the correct user.
- Lesson completion emits one validated, idempotent event.
- Lesson content remains accessible on supported mobile and desktop widths.

### Phase 4 — Learning-history and content migration

**Objective:** Preserve Primer's existing learner records and content operations.

Work:

- Implement the account-linking process.
- Implement a dry-run migration tool.
- Import validated LearningBackupV2 records.
- Import Primer published-learning progress.
- Preserve notes, bookmarks, learning events and workbench records.
- Migrate content collections, published lessons, revisions and review history.
- Add migration receipts, conflict reports and retry support.
- Define the supported offline/local-first behaviour in UPSHIFT.

Acceptance:

- Migration is idempotent.
- Duplicate or conflicting identity links are rejected.
- Event-ID conflicts are quarantined.
- Source and target record counts reconcile.
- A sample of imported projects preserves all artifact versions and dependencies.
- Incomplete event histories are reported, not repaired silently.
- Users can access their migrated records under the correct Quizare UID.
- Rollback and source-retention procedures are tested.

### Phase 5 — Build and portfolio

**Objective:** Let users turn learning into demonstrable work.

Work:

- Port/adapt project templates and workbench validation.
- Integrate the multi-step project experience.
- Preserve project artifact versioning and dependencies.
- Add self-review rubrics.
- Add private portfolio.
- Add explicit sharing controls.
- Link projects and artifact submissions to advancement actions/evidence.

Acceptance:

- Users can start a project and save drafts.
- Artifact revisions are retained.
- Changing an earlier artifact marks dependent later work stale where the existing rules require it.
- Project completion is validated.
- Portfolio visibility is private by default.
- An artifact's verification level is visible and accurate.
- Existing project recovery/validation tests pass after adaptation.

### Phase 6 — Quizare evidence integration

**Objective:** Make verified assessment outcomes contribute to development without changing the assessment engine.

Work:

- Emit trusted assessment events from Quizare's finalised result lifecycle.
- Link result references to relevant goals and competencies.
- Provide a unified progress/evidence view.
- Consolidate Primer's duplicate competition feature after migration and parity review.

Acceptance:

- Only server-finalised results create official challenge evidence.
- A client cannot fabricate an official result event.
- Replayed result events do not duplicate evidence or progression.
- Existing creator/reviewer/moderator separation remains intact.
- Existing scoring, result finalisation and leaderboard tests pass.
- Primer competition history remains recoverable.

### Phase 7 — Personal Coach

**Objective:** Turn the lesson-scoped assistant foundation into a useful personal coach.

Work:

- Port the useful context and response-validation logic from Primer.
- Add persistent, user-owned Coach conversations.
- Add Ask, Plan, Learn and Review modes.
- Supply authorised goal, learning, project and assessment context.
- Add source/context references and clear uncertainty handling.
- Keep model invocation server-side.
- Add rate and usage limits.

Acceptance:

- The Coach can explain an existing lesson accurately using its source context.
- It can recommend a relevant lesson or project based on the active goal.
- It can propose a plan but cannot activate consequential changes without the required user confirmation.
- It does not expose another user's data.
- Conversation retention and deletion rules work.
- AI unavailability does not break normal learning or assessment features.

### Phase 8 — Initial AI Workforce and commercial workflows

**Objective:** Add controlled execution and practical advancement.

Work:

- Introduce Research, Creation and Review work types.
- Implement the work-item lifecycle, status, usage limits and approval records.
- Save outputs as user-owned artifacts.
- Add basic content planning, professional offer creation and opportunity records.
- Add outcome and revenue recording with explicit provenance.
- Add weekly Coach reviews.

Acceptance:

- Work items are auditable and idempotent.
- User approvals are required for consequential external actions.
- Research outputs preserve sources and caveats.
- Generated work can be edited by the user.
- User-reported income is not represented as independently verified revenue.
- Usage limits and cost controls are demonstrably enforced.

### Phase 9 — Controlled pilot and commercial validation

**Objective:** Establish whether the integrated product causes meaningful advancement and earns repeat usage.

Work:

- Recruit a small cohort across the selected initial professional audience.
- Observe onboarding, goal approval and first meaningful result.
- Review learning-to-project conversion.
- Review assessment-to-action conversion.
- Observe Coach usefulness and AI task success.
- Measure outcomes and 30-day retention.
- Test pricing only after the free/core experience delivers value.

Acceptance:

- Users can complete the first advancement journey without operator intervention.
- Support can recover failed account linking and migration cases.
- Metrics distinguish activity from actual outcomes.
- AI cost per active user is understood.
- The product has evidence of user value before wider feature expansion.

---

## 15. First end-to-end vertical slice

The first complete UPSHIFT journey should be deliberately narrow:

**A professional wants to become more capable using AI and apply that capability to valuable work.**

1. The person signs in using Quizare.
2. UPSHIFT gathers a concise professional profile and ambition.
3. The Coach proposes one primary 30-day objective and explains its assumptions.
4. The user edits and approves the objective.
5. UPSHIFT recommends one relevant Primer learning path.
6. The user completes a lesson and a protected knowledge check.
7. UPSHIFT recommends a practical project.
8. The user submits a real project artifact through the Build experience.
9. The user optionally demonstrates relevant knowledge through a Quizare challenge.
10. The Coach reviews the learning, project and assessment evidence.
11. The user chooses the next action and updates the goal.

The first journey does not need public content publishing, a CRM, automated outreach, payment processing or a large agent network.

It must prove that the platform can guide a person from intention to learning to application to evidence.

---

## 16. Metrics and product validation

### 16.1 North-star metric

**Meaningful Advancement Rate**

The percentage of active users who achieve at least one meaningful, supportable advancement outcome in a rolling 30-day period.

Possible qualifying outcomes include:

- Demonstrating a new practical capability.
- Completing a reviewed project artifact.
- Passing a relevant validated assessment.
- Producing a professional offer or deliverable.
- Generating a qualified opportunity.
- Securing a customer or commercial engagement, where the evidence is appropriately verified.

A lesson opening, message sent to the Coach, number of AI prompts or time spent in the application is not sufficient on its own.

### 16.2 Supporting metrics

| Metric | Question answered |
|---|---|
| Activation | Does a new user reach a useful first result? |
| Goal approval | Do users understand and accept their advancement plan? |
| Next-action completion | Do users act on the recommended priority? |
| Learning application | Does learning lead to a practical project or action? |
| Assessment performance | Is relevant knowledge being demonstrated? |
| Project completion | Are users producing useful deliverables? |
| AI task success | Do AI workers complete useful, acceptable work? |
| Opportunity generation | Are users pursuing relevant opportunities? |
| 30-day retention | Does the product continue to deliver value? |
| Paid conversion | Is the value strong enough to support a subscription? |

### 16.3 Avoid vanity metrics

Do not treat total lesson views, quiz attempts, streaks, messages, AI tokens or time in the application as proof that UPSHIFT is succeeding.

Use engagement measures diagnostically. Use evidence of advancement to evaluate outcomes.

---

## 17. Testing and regression strategy

### 17.1 Preserve Quizare's existing gates

Run the current Quizare quality gates at the relevant integration checkpoints. At minimum, preserve:

~~~bash
npm run lint
npm test
npm run lint:rules
npm run test:rules
npm run test:authz
npm run build
~~~

Run the relevant Playwright suites, including authentication, role acceptance, creator workflow, navigation and responsive coverage. Use the full project acceptance sweep where appropriate.

Do not remove a failing existing test merely to make the new integration pass.

### 17.2 Bring over Primer tests selectively

Port and adapt the tests that protect the learning and project behaviour:

- Learning profile repository and startup.
- IndexedDB transactional record store.
- Profile-generation concurrency, interruption and quota handling.
- Profile restore coordinator.
- Learning event validation, replay and conflict detection.
- Backup validation and restore.
- Lesson-card rendering and navigation.
- Published lesson integrity and protected answers.
- Learning progress and offline sync behaviour.
- Workbench entry/project validation.
- Artifact version dependencies.
- Competency assessment and evidence derivation.
- Content publication and review permissions.

Do not copy Primer's entire test harness and project configuration if the test can run within Quizare's existing harness. Preserve the behavioural assertions, fixtures and edge cases.

### 17.3 New integration-specific tests

Add tests for:

1. Quizare account linking with verified proof of control.
2. Duplicate account link rejection.
3. User ownership for every new domain route.
4. Primer local backup validation and safe import.
5. Migration idempotency and retry.
6. Conflicting legacy event IDs.
7. Source-to-target count and content reconciliation.
8. User data isolation after import.
9. No leakage of private learning notes or profile data.
10. Protected lesson answer handling.
11. Project artifact version and dependency integrity.
12. Evidence provenance and verification level.
13. Quiz result event emitted only after finalisation.
14. Replay-safe advancement event processing.
15. Coach cannot access another user's context.
16. Coach cannot directly mutate protected domain records.
17. AI worker approval, cancellation, retry and cost limits.
18. Existing Quizare assessment and governance workflows unchanged.

### 17.4 End-to-end regression journeys

At every major cutover, verify:

- Existing Quizare user signs in and opens a challenge.
- Creator creates/submits a challenge and reviewer/moderator workflows remain intact.
- Participant registers, completes a challenge and sees only permitted results.
- Existing Quizare profile and challenge history remain available.
- A linked Primer user imports learning history.
- The same user opens and resumes a migrated lesson.
- The user opens a migrated project and continues its latest artifact.
- The user completes a learning action and sees one valid advancement event.
- The Coach recommends a relevant next action.
- The user can revoke or delete optional Coach memory according to policy.

### 17.5 Performance and bundle safeguards

- Keep large feature screens lazy-loaded.
- Avoid loading the learning catalogue and AI code on the initial Today view unless needed.
- Paginate content, project records, events and audit history.
- Cache published, non-sensitive catalogue data deliberately.
- Do not cache private learning or Coach data across accounts.
- Measure initial route bundle and lesson-player load after integration.
- Avoid adding libraries when a small existing utility or native API is sufficient.

---

## 18. Operational and release safeguards

- Quizare remains the only production runtime being extended for UPSHIFT.
- Keep its current explicit production Firebase project validation.
- Keep server secrets outside Vite/client environment variables.
- Use least-privilege runtime credentials.
- Do not activate a new paid cloud service or billing dependency without separate approval.
- Keep AI provider credentials in server-side secret storage.
- Add health/readiness checks for newly required dependencies.
- Add structured logs and correlation IDs for migration, Coach and AI work items.
- Never log access tokens, private notes, full personal profile content or sensitive AI conversation text unnecessarily.
- Establish backup and restore coverage for new UPSHIFT collections before storing pilot user data.
- Keep a migration manifest and execution log.
- Use feature flags only for genuinely staged capabilities, with an explicit removal plan.
- Maintain a documented rollback path for each phase.
- Never make Primer's shared Smash JAMB Firebase configuration a target of Quizare deployment scripts.

---

## 19. Explicit decisions and open questions

### 19.1 Decisions made by this blueprint

| Decision | Direction |
|---|---|
| Primary repository | Quizare |
| Product identity | UPSHIFT, subject to final brand/domain clearance |
| Primary Firebase/Auth foundation | Existing Quizare production project, quizare-prod |
| Backend architecture | Existing Quizare trusted API, modular monolith |
| Primary navigation | Today, Learn, Build, Challenges |
| Learning source | Selected Primer domains, content and components |
| Project source | Primer Workbench/project domain |
| Assessment source | Quizare only |
| Coach source | Evolve Primer's lesson assistant; do not reuse it as-is |
| Initial workforce | Research, Creation and Review task types |
| User identity | Quizare UID canonical; Primer UID linked only after verification |
| Migration posture | Additive, dry-run, idempotent, reversible |
| Initial commercial scope | Guided professional advancement; no marketplace |

### 19.2 Decisions requiring confirmation before their implementation phase

1. Final UPSHIFT name, trademark/domain status and public positioning.
2. First cohort and profession mix.
3. Initial curated learning paths and projects.
4. Whether local-first learning remains the primary offline model or whether a more cloud-backed model is appropriate after migration.
5. Whether the first legacy data transfer uses user-export/import or a secure browser-origin migration bridge.
6. Which Primer content collections and historical competition records are eligible for migration.
7. Which content-authoring and reviewer permissions should exist in the first UPSHIFT release.
8. AI model/provider selection, budget limits and pricing assumptions.
9. Portfolio sharing and mentor-review policy.
10. Pilot geography, payment provider and subscription pricing.

Do not block the entire product foundation on decisions that are only relevant to later phases. Equally, do not make an irreversible choice before its phase requires it.

---

## 20. Definition of done for the integration

The transformation is not complete merely because Quizare has been rebranded or Primer screens appear inside it.

The integration is successful when:

- A user can sign in through the Quizare account foundation.
- The user can establish and manage one primary advancement objective.
- Today provides a useful, prioritised next action.
- The user can learn inside the UPSHIFT application through the integrated Primer learning domain.
- Learning progress, notes, bookmarks and project work are preserved and associated with the correct canonical user.
- The user can build and retain practical project artifacts.
- Quizare continues to provide trusted assessments and competition results.
- Learning, project and challenge evidence can contribute to a coherent advancement record without duplicating their source data.
- The Coach can use authorised context to guide and review progress.
- The initial AI workers can execute bounded tasks with appropriate approval, cost and audit controls.
- Users can inspect, correct, export and control their personal context.
- Existing Quizare competition, security, role, result and operational tests still pass.
- Primer's original records remain recoverable until the migration is formally signed off.
- The product remains focused, fast and understandable rather than becoming a collection of unrelated tools.

---

## 21. Recommended immediate engineering sequence

Do these in order:

1. **Freeze this integration direction.** No feature implementation should contradict the repository, identity, domain or migration decisions in this document.
2. **Run Phase 0 as a read-only audit.** Produce the exact Primer collection/data inventory and Quizare target inventory.
3. **Capture the current Quizare test and production baseline.** Retain outputs and SHAs.
4. **Define and test the canonical account-linking contract.** Do not start bulk migration before this is proven.
5. **Design the first Today + one goal + one learning path + one project vertical slice.**
6. **Implement the UPSHIFT shell and advancement foundation in Quizare.**
7. **Integrate Primer learning and project capabilities in small, testable modules.**
8. **Connect Quizare's authoritative results to the advancement evidence model.**
9. **Evolve the Coach and then add bounded AI workers.**
10. **Run a controlled pilot before expanding studios, integrations or monetisation.**

### Final engineering principle

**Do not merge two applications. Integrate the capabilities that make one product more valuable.**

Quizare is the foundation because it already provides the central application, identity direction, trusted assessment engine and governance infrastructure. Primer contributes the learning, practical development and competency capabilities. UPSHIFT adds the intelligence that connects ambition, learning, execution and outcomes.

The engineering objective is not to make Quizare bigger. It is to make every retained capability serve the same user journey.
