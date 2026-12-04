# UPSHIFT — First Release Screen and Interaction Specification

**Document ID:** UPSHIFT-UX-001  
**Version:** 1.0.0  
**Status:** Working specification under accepted DEC-001–DEC-004  
**Prepared:** 1 December 2026  
**Implementation repository:** \`maxxmitchy/quizare\`  
**Product and architecture authority:** [UPSHIFT Integration Blueprint](./UPSHIFT_INTEGRATION_BLUEPRINT.md)

This document translates the accepted opportunity-to-evidence journey into an implementable experience. It does not authorise production data changes, external integrations, payments or public launch.

---

## 1. Experience objective

The first UPSHIFT release should make one thing obvious to a new user:

**I can use my existing professional capability to identify a real problem, shape a credible service offer, create proof, test it with a buyer and learn what to do next.**

The application must not feel like a navigation shell containing unrelated Coach, Learn, Build and AI pages. All screens should retain the user's current goal and help complete the same journey.

### Experience principles
1. Outcome before features.
2. One clearly prioritised next action on Today.
3. Progressive disclosure; collect only the information needed for the next decision.
4. A user can complete work manually when AI is unavailable.
5. AI-generated material is clearly distinguishable from user facts and external evidence.
6. The user approves consequential decisions and all external actions.
7. Reusable industry-neutral screens; pharmacy wording comes from a vertical starter pack.
8. Compact, readable interface hierarchy. Working screens should prioritise content and action over oversized display typography.
9. Empty, loading, error, offline and interrupted-work states are designed, not left as afterthoughts.
10. No fabricated progress, metrics, testimonials, buyer feedback or outcomes.

---

## 2. Global application structure

### 2.1 Primary navigation

The ordinary UPSHIFT user sees exactly four primary destinations:

| Destination | Label | Job |
|---|---|---|
| Today | Today | What matters now and why |
| Learn | Learn | What I need to understand or practise |
| Build | Build | What I am researching, creating, reviewing or testing |
| Challenges | Challenges | How I assess or demonstrate relevant knowledge |

Coach is globally available as a contextual action, not a fifth full-width destination. The first implementation can use a compact persistent Coach action that opens a side panel/drawer on larger screens and a full-height sheet on smaller screens.

### 2.2 Account and specialist workspaces

Do not place creator, reviewer, moderator and administrator consoles in the primary learner navigation.

Retain role-gated access through the account/workspace area:
- Profile and account settings.
- Evidence and activity history.
- Creator workspace.
- Reviewer workspace.
- Moderator workspace.
- Administrator workspace.
- Privacy, export and data controls.

Visibility in the menu is not authorization. Existing backend role checks and protected view access remain authoritative.

### 2.3 Route strategy and backwards compatibility

The existing route system uses \`AppView\` in \`src/services/QuizareContext.tsx\`, static route mapping in \`src/domain/app-routing.ts\`, rendering in \`src/App.tsx\` and navigation in \`src/components/Navbar.tsx\`.

Recommended canonical routes:

| Destination | Canonical route | Notes |
|---|---|---|
| Today | \`/\` | Authenticated users see Today; signed-out users get a minimal public entry/sign-in state |
| Learn | \`/learn\` | Lesson discovery and recommended learning |
| Lesson | \`/learn/:lessonId\` | Published lesson player |
| Build | \`/build\` | Active opportunity and work overview |
| Opportunity | \`/build/opportunities/:opportunityId\` | Buyer/problem hypothesis and research |
| Offer | \`/build/offers/:offerId\` | Offer specification and versions |
| Market test | \`/build/market-tests/:marketTestId\` | Test plan, feedback and conclusion |
| Challenges | \`/challenges\` | Existing Quizare discovery experience |
| Challenge detail/live/results | Existing quiz paths | Keep existing deep links valid |
| Coach | \`/coach\` | Optional conversation-history/deep-link route; Coach still opens contextually |

Backwards-compatible aliases:
- \`/discover\` continues to resolve to the Challenges discovery view.
- \`/creator\`, \`/review\`, \`/dashboard\`, \`/profile\` and \`/admin\` remain valid.
- \`/quizzes/:id\`, \`/quizzes/:id/live\` and \`/quizzes/:id/results\` remain valid.
- If a legacy path is later redirected, use a replace navigation where appropriate and preserve the query/hash semantics that matter.

Do not repurpose a legacy route in a way that breaks saved bookmarks, challenge invitations or operational workflows.

### 2.4 Shell behaviour

- The shell remains one application and one authenticated Quizare account.
- Preserve the existing live-arena focused mode where global navigation is hidden.
- Keep creator/reviewer/admin access rules exactly as they are until a separately tested integration change is approved.
- Lazy-load Learn, Build and Coach-intensive components.
- Avoid loading learning catalogues, AI task history or project artifact lists on the initial Today route.
- Theme mode continues to work across new components.
- Responsive navigation must provide keyboard access, visible focus, accessible labels and minimum touch targets.

---

## 3. First-session experience

### Objective

Capture just enough professional context to produce a useful first opportunity hypothesis. Do not ask the user to complete a long CV, business plan or personality test.

### Flow

**Step 1 — Intention**
- Heading: "What would you like to make progress on?"
- Default journey: turn existing professional knowledge and experience into a marketable service.
- Allow a user to describe another advancement ambition without forcing it into the default path.
- Explain that the platform helps the user research and test an offer; it does not guarantee earnings.

**Step 2 — Professional context**
- Current profession/role and work setting.
- Experience areas the user chooses to disclose.
- Industry/market exposure.
- Optional experience duration.
- Do not infer competence from job title or years alone.

**Step 3 — Problems solved**
- Ask for two or three practical problems the user has helped solve.
- Ask who benefited and what changed.
- Allow "I have not documented this yet."
- Encourage evidence examples without making uploads mandatory.

**Step 4 — Constraints**
- Available time or capacity.
- Tools/resources the user can access.
- Delivery preferences (remote, on-site, mixed) only when relevant.
- Avoid collecting sensitive personal information unless a clear purpose is established.

**Step 5 — First opportunity hypothesis**
- Coach proposes up to two candidate directions.
- Label these as hypotheses, not market facts.
- Show which user statements and evidence informed each suggestion.
- User selects, edits or rejects the hypothesis.

**Step 6 — Today hand-off**
- Create a draft goal and opportunity brief.
- User reviews and activates the goal.
- Present one first action and a brief reason.
- Allow the user to pause and return later.

### Acceptance
- All fields are editable.
- Optional fields can be skipped.
- Draft progress is recoverable.
- No model-generated capability claim is silently stored as fact.
- Goal activation is an explicit user action.

---

## 4. Today — advancement command centre

### Primary job

Answer: **What is the single most useful thing I should do next, and why?**

### First-release layout

**A. Header**
- Small page title: Today.
- Brief, non-intrusive greeting.
- Global Coach action.

**B. Primary goal card**
- Goal title and desired outcome.
- Current lifecycle/status.
- One prioritised next action.
- Why the system recommends it.
- Continue action opens the exact related record.

**C. Journey progress**
A small sequence:
1. Capability.
2. Opportunity.
3. Offer.
4. Proof.
5. Buyer test.
6. Learn and improve.

Show state labels (not invented percentages): Not started, In progress, Needs review, Ready to test, Completed, Blocked.

**D. Active work**
- Draft/research/offer/artifact needing attention.
- Pending AI work item requiring approval.
- A lesson linked to a demonstrated capability gap.
- Keep this section limited to the most relevant items.

**E. Evidence snapshot**
- Recent completed actions and source type.
- Distinguish self-reported, source-backed, AI-generated, system-recorded and independently verified items.
- No vanity counters as the primary proof of progress.

### Recommendation rules
- One primary active goal at first.
- If a decision is blocked by missing data, say what is missing.
- If a task requires the user, do not make an AI work item appear as if it is progressing independently.
- If there is no reliable basis for a recommendation, ask the user to choose rather than inventing a next action.
- A lesson opening, Coach message or AI generation alone does not count as meaningful advancement.

### Empty state
When the user has no goal:
- Explain what UPSHIFT does.
- Offer "Start with your experience".
- Show one example opportunity as a clearly labelled example, not a live user result.
- Do not seed false progress or a fabricated pharmacy outcome.

---

## 5. Learn — targeted capability development

### Primary job

Answer: **What do I need to know or practise to move this real project forward?**

### First-release layout
- "Recommended for your current goal" as the first content group.
- Resume the last active lesson when appropriate.
- Small, curated topic groups; no large empty catalogue.
- Search/discovery only for published, reviewed content.
- Show lesson time estimate, learning outcome, content owner/source and last review date.

### Lesson player

Use the selected Google Primer interaction principles without importing Primer code:

1. Cover: outcome, topic and estimated time.
2. Quick Start: prompt, example or interaction.
3. Teaching cards: short, focused explanation and visual example.
4. Mid-Lesson Activity: learner applies the concept.
5. Knowledge check or reflection where useful.
6. Do This Now: practical action tied to the user's current goal or Build artifact.
7. Recap: key ideas and next action.

### Lesson states
- Not started.
- In progress, with resume position.
- Completed.
- Needs revision (where the lesson has a defined revisit mechanism).

A lesson completion is evidence that the lesson was completed, not proof of skill mastery. Protected knowledge-check answers remain server-authoritative.

### First curated path (content hypothesis)

Create a small initial path around the opportunity journey:
1. Recognising credible capability from real work.
2. Choosing a specific buyer/problem hypothesis.
3. Conducting problem discovery without leading the buyer.
4. Defining a scoped productised service.
5. Creating a useful sample deliverable.
6. Testing an offer and recording evidence honestly.

Lesson content must be reviewed and source-backed where it teaches factual or professional material. Pharmacy-specific content only enters after the manual validation gate and relevant professional review.

---

## 6. Build — one coherent workbench

### Primary job

Answer: **What am I creating, testing or improving?**

Build is the workspace for the opportunity-to-evidence journey. It is not a public marketplace, CRM or generic file manager.

### Build overview

Show one active opportunity with five work stages:
1. Opportunity brief.
2. Research.
3. Offer.
4. Proof and review.
5. Market test and evidence.

Secondary projects may be visible later, but the first journey should prioritise one active opportunity.

### 6.1 Opportunity brief

Fields:
- Buyer role/profile (non-identifying).
- Problem hypothesis.
- Consequence/importance hypothesis.
- Current alternatives.
- Desired buyer outcome.
- Assumptions and open questions.
- Evidence links.
- Research status and next question.

Separate user facts, cited research and AI synthesis.

### 6.2 Research workspace

Show:
- Research question.
- Summary findings.
- Sources with title, publisher, canonical URL, publication/retrieval date and relevant supported claim.
- Counter-evidence, unknowns and contradictions.
- Confidence/quality assessment with a reason.
- User review state.

Actions:
- Ask Research Worker for a bounded task.
- Edit the question.
- Save a finding to the opportunity.
- Mark a finding as not relevant.

Never treat an AI-created citation or a search snippet as a verified source without a successful source check.

### 6.3 Offer workspace

Use an explicit structured specification:
- Target buyer.
- Buyer problem.
- Proposed outcome.
- Scope.
- Exclusions.
- Deliverables.
- Delivery method/process.
- Timeframe and capacity.
- Proof/sample.
- Differentiators and limits.
- Pricing hypothesis and assumptions.
- Readiness/review state.

A material edit creates an immutable new offer version. The user can compare versions and see which version a review or market test refers to.

### 6.4 Proof-of-work workspace

- Create or attach a sample deliverable.
- Identify source material and generated content.
- Preserve versions and dependencies.
- Mark sample work clearly as demonstration material.
- Show review findings and unresolved issues.
- Keep portfolio visibility private by default.

### 6.5 Review workspace

Review criteria:
- Buyer/problem clarity.
- Evidence quality and traceability.
- Scope and exclusions.
- Deliverability and capacity.
- Realistic timeframe.
- Unsupported claims.
- Relevant professional/data/security boundaries.
- Pricing assumptions (not a claim about market rate).

Review status:
- Draft.
- Changes requested.
- Approved for user-led market test.
- Retired.

AI Review is advisory. It does not certify professional, regulatory or legal compliance.

### 6.6 Market-test workspace

The test must reference one specific offer version.

Fields:
- Hypothesis being tested.
- Buyer criteria.
- User-selected channel.
- Planned activity.
- Evidence/signals sought.
- Start/end status.
- Conclusion and next decision.

Feedback record:
- Date.
- Interaction type.
- Signal (problem acknowledged, interested, requested proposal, committed to pilot, paid, not interested, problem not prioritised, no response, other).
- Summary, objection and requested change.
- Buyer reference label (optional pseudonym).
- Evidence and provenance.

Do not store buyer contact information or build a full CRM in this release. The professional records the interaction; UPSHIFT does not autonomously message or publish.

---

## 7. Coach and AI Workforce interaction

### 7.1 Coach

Coach should be globally reachable and context-aware. It should support four user-facing modes:
- Ask: think through a question.
- Plan: propose a strategy or next action.
- Learn: explain a concept and recommend a lesson/action.
- Review: help interpret evidence or critique a user artifact.

Coach should:
- Know the active goal and authorised work references.
- State what it knows, what it assumes and what it does not know.
- Explain recommendations.
- Link advice to actual records.
- Propose changes for user approval.
- Never silently activate a plan, publish work, contact a buyer, alter official results or make a financial commitment.

### 7.2 AI Workforce

Do not put three independent agents in the main navigation. Use one task system with three task types:
- Research.
- Creation.
- Review.

The user sees the task, what information it will use, status, output, limitations and expected usage/cost where available. Outputs are saved as drafts or findings; a user approves them before they become accepted work.

### 7.3 Failure and retry

- A model/provider outage must not block manual work.
- Failed work items show a clear reason and retry action.
- Retries must not create duplicate artifacts.
- The user can cancel cancellable tasks.
- No hidden, unbounded background agent execution.

---

## 8. Challenges — preserve Quizare's authoritative engine

Challenges retains the current Quizare experience:
- Challenge discovery and details.
- Registration and access.
- Timed participation and reconnection handling.
- Question governance, review and moderation.
- Server-authoritative results and leaderboards.
- Challenge history.

UPSHIFT may reference relevant finalised results as evidence. It must not duplicate official score records or let the client invent a result.

Creator, reviewer, moderator and administrator workflows remain protected and accessible through the account/workspace area.

---

## 9. Global component and state requirements

### Required component families
- Primary application shell and responsive navigation.
- Goal/next-action card.
- Journey status/progress indicator.
- Opportunity brief form and detail view.
- Research finding and source card.
- Offer editor and version comparison.
- Artifact viewer/editor and version list.
- Review findings and approval controls.
- Market-test plan and feedback form.
- Lesson cover, teaching card, activity and recap components.
- Contextual Coach panel.
- AI work-item status/approval panel.
- Evidence provenance label.
- Data/export/privacy controls.

### Every data-driven screen must handle
- Initial load.
- Empty state.
- Validation error.
- Permission denied.
- Network failure.
- Retry.
- Stale/conflicting version.
- Save in progress/saved.
- Offline or interrupted work where the feature supports it.

### Design tokens and visual direction
- One shared visual system; no imported Primer CSS or runtime.
- Compact, legible working-screen typography.
- Clear hierarchy between primary action, secondary action and metadata.
- Consistent focus, hover, active, disabled and error states.
- Light and dark themes.
- Avoid charts unless the underlying data and comparison are meaningful.
- Any inventory charts must show units, observation period, data quality and source.

---

## 10. Implementation map in the existing Quizare repository

This is the recommended file-level map, based on the currently inspected repository. It is not a claim that these UPSHIFT modules already exist.

### Frontend integration points

| Existing file | Recommended responsibility |
|---|---|
| \`src/services/QuizareContext.tsx\` | Extend only the navigation/view type and shared shell state; do not move UPSHIFT domain records into this large context |
| \`src/domain/app-routing.ts\` | Add canonical UPSHIFT routes and retain legacy route aliases |
| \`src/domain/app-routing.spec.ts\` | Test canonical routes, deep links, unknown paths and legacy compatibility |
| \`src/App.tsx\` | Lazy-load Today, Learn, Build and Coach experiences; keep existing challenge and protected workspace rendering |
| \`src/components/Navbar.tsx\` | Implement the four main destinations and account/workspace access |
| \`src/config/brand.ts\` | Use the accepted UPSHIFT product identity while preserving currency/payment constants that still govern Quizare |
| \`src/services/quizareApi.ts\` | Keep existing Quizare contracts intact; add a separate UPSHIFT API client module for new domains |
| \`src/components/upshift/\` | New UPSHIFT UI component area; components are grouped by experience/domain as needed |

Recommended initial frontend modules:
- \`src/components/upshift/TodayView.tsx\`
- \`src/components/upshift/LearnView.tsx\`
- \`src/components/upshift/BuildView.tsx\`
- \`src/components/upshift/CoachPanel.tsx\`
- \`src/services/upshiftApi.ts\`
- \`src/domain/upshift-routing.ts\` only if route contracts become too complex for the existing routing module; do not create a second router.

### Backend integration points

| Existing file | Recommended responsibility |
|---|---|
| \`backend/src/app.ts\` | Mount UPSHIFT route groups without changing existing route behaviour |
| \`backend/src/middleware/require-auth.ts\` | Reuse the verified canonical Firebase UID |
| \`backend/src/middleware/require-verified-email.ts\` | Apply only where the action requires verified email; do not bypass existing protection |
| \`backend/src/domain/\` | Add pure validation and lifecycle rules |
| \`backend/src/repositories/\` | Add owner-scoped Firestore persistence behind repositories |
| \`backend/src/routes/\` | Add domain route groups incrementally |
| \`backend/src/app.test.ts\` | Add unauthenticated route coverage and API registration checks |
| Existing emulator tests | Add cross-user, ownership, state-transition, idempotency and deletion/export cases |

Recommended first backend groups, introduced only as the corresponding vertical slice is built:
- Advancement profile and goal.
- Opportunity and research.
- Offer and artifact.
- Market test and feedback.
- Learning progress.
- Coach and AI work items.
- Evidence projection.

Do not create microservices or give an AI provider generic Firestore access.

### Initial implementation order

**UI/navigation increment**
1. Preserve a baseline and create a feature branch.
2. Extend the route union and route resolver with tests.
3. Implement the shell and navigation.
4. Add empty-state Today, Learn and Build route shells only when each has a meaningful next action.
5. Verify existing challenge deep links and role-gated workspaces.

**First persisted product increment**
1. Add validated advancement profile and goal records/API.
2. Add Today backed by persisted goal/action data.
3. Add opportunity brief and offer version lifecycle.
4. Add Build workspace and local/manual market-test records.
5. Add evidence provenance and user-visible progress.

**Assistance increment**
1. Add contextual Coach with read-only approved context.
2. Add durable Research/Creation/Review work items.
3. Add approval, cancel, idempotency, usage and cost controls.
4. Add the first targeted Learn path and its practical action.

Do not implement pharmacy-specific automated analysis until the manual pilot has validated the method, minimum data and buyer demand.

---

## 11. Screen-level acceptance criteria

The first release is accepted only when:

1. An authenticated user can complete or resume the short setup flow.
2. The user can create and activate one primary opportunity goal.
3. Today shows the real goal, one explainable next action and accurate status.
4. Build retains an opportunity brief, research references, offer versions, sample artifacts, review findings and market-test records.
5. Research separates sources, assumptions, counter-evidence and unknowns.
6. Offer versions are immutable once referenced by a review or market test.
7. A market test references a specific offer version and is user-led.
8. Feedback provenance is clearly labelled.
9. Learn supports a lesson with Quick Start, teaching cards, an activity and Do This Now.
10. Coach can guide the user without directly mutating protected records.
11. AI tasks can be inspected, approved, rejected, cancelled and retried safely.
12. Challenges and all specialist workspaces continue to function under existing access controls.
13. Cross-user reads/writes are rejected.
14. User work can be exported/deleted according to the implemented policy.
15. Existing Quizare security, result-authority and regression suites continue to pass.

---

## 12. Design review checklist before implementation

- [ ] One coherent user journey, not disconnected pages.
- [ ] Navigation labels and destinations are unambiguous.
- [ ] Legacy Quizare routes remain compatible.
- [ ] Coach action is easy to find but does not compete with primary navigation.
- [ ] Today gives one clear next action and explains why.
- [ ] Every action links to the authoritative record.
- [ ] Learn actions connect to real work.
- [ ] Build captures offer and market-test versions.
- [ ] Evidence labels distinguish self-report from system/independent verification.
- [ ] AI outputs are visibly drafts until approved.
- [ ] No fake progress, testimonials, revenue or buyer signals.
- [ ] Pharmacy examples are configurable content, not hard-coded core architecture.
- [ ] Data minimisation and deletion/export are included from the start.
- [ ] Typography, density and responsive behaviour are comfortable on mobile.


## 13. First-release implementation boundaries: Coach, AI Workforce and Community

The current first functional Coach release provides Ask, Plan, Learn and Review. Advancement, Learning and Build context are optional per message, off by default and reset after submission. Conversation history is session-only. If the backend provider is not configured, the interface must show an unavailable state; it must never fabricate an answer.

The initial AI Workforce provides Research, Creation and Review as bounded task types. Work items are owner-scoped, idempotent, rate-limited and persisted with usage/model provenance. Generated output remains a private draft until the owner accepts or dismisses it. Acceptance does not publish, send messages, make purchases, change permissions or mutate official assessment records. This first slice is synchronous and does not yet provide background queues, in-flight cancellation or automatic retry. Research uses supplied material only and does not claim web research or citations.

The Community first release supports authenticated member discussions, owner-only private drafts, moderated member posts/replies, member reporting, moderator approve/hide/restore and owner withdrawal. Taking action on a report hides the target atomically. Community posts/replies are informal peer exchange; they are not independent verification or credentials. Build's separate reviewer workflow remains the source of attributable independent artifact assessment. Direct messaging, push/email notifications, artifact attachments and anonymous public posting are out of scope for this slice.
