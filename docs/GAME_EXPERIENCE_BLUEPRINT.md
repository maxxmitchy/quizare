# QUIZARE — Product Experience Blueprint

**Product direction: Professional quiz and assessment platform with a strong, engaging gaming experience**  
**Primary identity:** A professional quiz and assessment platform for knowledge, participation, learning and fair competition.  
**Core promise:** Choose a discipline. Enter a competition. Prove your knowledge. Build your competitive legacy.

QUIZARE combines professional-grade quiz and assessment governance with a deliberately engaging competitive game experience. The game loop—challenges, timed participation, progression, achievements, rankings and satisfying feedback—is a core interaction layer. Professional credibility, fair play and trusted outcomes remain non-negotiable.

## 1. Product pillars

1. **Competition first.** Quiz or Competitions, quizzes, results and rankings are the central loop.
2. **Persistent participant identity.** Every member has a participant profile and a visible competitive history.
3. **Long-term progression.** Points, levels, achievements and assessment periods reward continued participation.
4. **Skill and fairness.** Quiz or Competition outcomes are based on the existing server-authoritative quiz scoring and tie-break rules—not lifetime Points, profile level or cosmetic status.
5. **Instant orientation.** The interface should communicate what is live, what is next and what the participant can do without lengthy reading.
6. **A complete game loop.** Discovery, challenges, timed play, results, progression, achievements and rankings should feel like one connected game experience, not disconnected website pages.
7. **No duplicate controls.** A discipline selector appears once in a context; search and status filters do not repeat it.
8. **Preserve functionality.** This is a full experience redesign, not permission to remove or weaken current workflows or APIs.

## 2. Core participant journey

**Discover → Choose discipline → Enter quiz details → Register / prepare → Take quiz → Receive verified result → See progress → Review rankings → Return for the next competition.**

The loop must work for a first-time visitor and a returning participant:
- Visitors can explore public competitions and understand how to join.
- Registration and personal participation require authentication and current eligibility.
- Returning participants land on a personalized dashboard with the next relevant action.
- The platform always distinguishes an upcoming event, an open registration, a live match and a completed/finalized result.

## 3. Product navigation model

### Primary destinations
- **Discover:** public discovery hub and quiz discovery.
- **My Dashboard:** personalized home, next match, registrations, recent results and progression.
- **Rankings:** assessment period, quiz or competition and other supported leaderboard views.
- **Profile:** identity, level, Points, achievements, history and public competitive record.
- **Create:** quiz/quiz or competition creation entry point for authenticated, verified members.
- **Governance:** creator pipeline, reviewer, moderator and administrator workspaces, shown only to authorized users.
- **Community:** existing discussion features.

Account controls, including Sign out, must be obvious on desktop and mobile. The live quiz hides unrelated global navigation.

### Product language
- Discover: central hub.
- Discipline: subject/category.
- Quiz or Competition: organized competition.
- Details: pre-match details and registration.
- Quiz / Live Discover: active timed quiz.
- Results: verified outcome.
- Assessment period: time-bounded progression/ranking cycle configured by the product.
- Points: progression currency/experience points, not competition score.
- Progress level: persistent participant progression tier derived from Points.
- Milestone: criteria-based milestone.
- Profile: persistent participant identity and record.
- Rankings: competitive standings for a defined scope.

Do not rename backend entities or API resources solely to match these labels.

## 4. Assessment periods, Points, levels and achievements

### Assessment periods
Assessment periods create a shared competitive chapter with a start/end window and a defined ranking scope. The product must support:
- Current assessment period identity and dates.
- Assessment period participation/progression summary.
- Assessment period leaderboard based on a clearly defined competitive metric.
- Past assessment period archive and final standings.
- Assessment period transition state: active, ending, finalized, archived.

Assessment period duration and rules must be configurable; do not hardcode a cadence or invent assessment period rewards. The assessment period system must not reset a participant's permanent account history, total Points, lifetime achievements or all-time record.

### Points
Points rewards engagement and progression, not quiz or competition placement itself. Award only for explicitly defined, server-verified events. Candidate events include completing an eligible competition, achieving a high-accuracy milestone, completing a first match, or reaching a participation milestone. Exact Points values and anti-farming caps must be approved in a separate balancing table before implementation.

Rules:
- Points is written/calculated by the trusted backend only.
- Never award Points from a client-side button, timer, route visit or unverified result.
- Prevent duplicate awards through idempotent event identifiers.
- Define eligibility, caps, reversals and audit history for each Points event.
- Do not award Points for abandoned/invalid attempts unless an explicit rule says so.
- Points never changes a quiz or competition's score or rank.

### Progress levels
Progress levels are derived from lifetime Points using a versioned progression curve. The curve must be documented and tested before activation. A participant's level is persistent and does not reset when a assessment period ends. Avoid pay-to-win or performance advantages from level.

### Milestones
Milestones are explicit, criteria-based milestones, for example first completed quiz or competition, consecutive participation, accuracy milestone or discipline breadth. This list is illustrative, not final. Each achievement needs:
- Stable ID and display metadata.
- Clear eligibility and threshold.
- Whether it is one-time, repeatable or assessment periodal.
- Server-side award condition.
- Award timestamp and source event.
- Optional rarity/visual treatment only when justified by real award counts.

Do not fabricate achievements or show locked/unlocked states without persisted criteria and data.

### Streaks and daily engagement
Streaks are optional engagement features, not the core product experience. If introduced, define timezone, qualifying event, grace behavior and missed-day rules. No punitive mechanics, manipulative notifications or streak loss pressure. Do not introduce streaks before product rules are approved.

## 5. Competitive integrity and leaderboard separation

These systems must remain distinct:

| System | What it measures | Authority |
|---|---|---|
| Quiz score | Performance in one quiz/quiz or competition | Existing trusted scoring engine |
| Quiz or Competition rank | Relative placement in that competition | Finalized server results and tie-break rules |
| Assessment period standing | Performance across the configured assessment period | Explicit assessment period aggregation rule |
| Points | Eligible progression events | Trusted Points ledger |
| Progress level | Lifetime Points progression tier | Versioned level curve |
| Milestones | Milestones met | Trusted achievement evaluator |
| Profile record | Participant's persistent history | Trusted profile/result records |

Assessment period leaderboard aggregation must be explicitly designed: eligible competitions, points/placement formula, treatment of ties, disqualifications, incomplete events and late result corrections. Do not silently equate assessment period standing with Points. A separate balancing/product decision is required before the assessment period ranking formula goes live.

No lifetime Points or level can be used as a substitute for quiz or competition score, and no unfinalized result can be presented as final.

## 6. Visual and interaction direction

### Identity
- Deep forest #172D29.
- Forest green #254B40 / #31584D.
- Warm amber #F3B76B.
- Warm off-white #FBFAF6.
- Muted sage #A9C5B3.
- Quiet neutral borders and secondary text.

### Feel
A real competitive game experience—not a conventional information dashboard with a few game labels. Use bold challenge artwork, strong live/upcoming states, large readable timers, tactile answer cards, visible progress, a visual winners' podium, level progress, earned badge reveals and satisfying completion feedback. Keep the professional visual quality and trusted assessment integrity, but let the game loop dominate the participant interface.

### Information density and game feel

- Treat participant screens as game surfaces, not reports or admin dashboards.
- Default to visual hierarchy, short labels, challenge artwork, progress indicators and clear actions.
- Keep descriptive copy to one short sentence; never use a large editorial hero paragraph to explain the product.
- Show only decision-critical facts by default. Put detailed rules, verification roles, tie-breaks, fee breakdowns and community threads behind collapsed disclosures.
- Do not stack multiple summary panels that repeat the same counts or status.
- Use animation and celebratory feedback for meaningful events (answer locked, quiz completed, level gained, badge earned, podium published), with reduced-motion support.
- Never fabricate scores, points, streaks, levels, badges, timers or prizes to make the interface feel more game-like.

### Screen behavior
- Discover: discovery hub and quiz discovery, not a marketing landing page.
- Quiz or Competition card: compact, scannable and action-oriented.
- Details: pre-match preparation.
- Live Discover: focused gameplay; no unrelated navigation or progression popups.
- Results: satisfying match conclusion with verified facts.
- Dashboard: personal dashboard, progression and next action.
- Profile: persistent participant identity and record.
- Rankings: competitive standings with clear scope and finality.
- Creator/Governance: operational workspaces retain function but share the visual language.

### Redundancy rules
- One discipline selection control per discovery context.
- Do not repeat the subject list in a second filter row.
- Search and status controls remain compact; advanced filters live behind one control.
- Do not repeat the same page message in multiple headings. Keep the default view intentionally lean: one title, one short prompt where needed, one primary action and only the 2–4 facts needed to make the next decision. Put governance, fee calculations, detailed rules, audit explanations and discussion threads behind disclosure controls or dedicated workspaces. Do not show empty placeholder panels, redundant metrics, long paragraphs or multiple explanatory cards on participant home screens.
- Never invent participant counts, match states, assessment period timers, Points, achievements, prizes or rankings.

## 7. Participant journey and screen map

1. **Public Discover:** discover disciplines and quizzes and competitions.
2. **Quiz or Competition Details:** inspect rules, timing, eligibility and registration.
3. **Sign-in / verification:** authenticate only when an action requires it; preserve a safe return destination.
4. **Registered participant state:** see readiness and match timing.
5. **Live Quiz:** play the existing timed quiz experience.
6. **Results:** see verified personal performance and official status.
7. **Progression reveal:** receive eligible Points/level/achievement changes only after trusted evaluation.
8. **Rankings:** inspect quiz or competition and assessment period standing.
9. **Dashboard/Profile:** see upcoming quizzes, history and long-term record.
10. **Return loop:** discover the next relevant competition.

## 8. Existing capabilities that must remain

Preserve public/private quiz or competition visibility, invite-code behavior, search/filtering, registration eligibility and deadlines, quiz creation and question editor, independent reviewer and moderator workflow, category proposals, governance, role assignment/revocation, suspension/reinstatement, audit history, discussions/reporting, timed question behavior, randomization, answer locking, reconnect behavior, FairPlay telemetry, server-authoritative scoring, tie-breaking and verified results. Payment and prize disbursement remain subject to the current beta scope and must not be re-enabled by this redesign.

## 9. Implementation sequence

**Stage A — Security and navigation foundation**
- Verify route/view access, role and assignment checks.
- Verify sign-out and clear stale private state.
- Add consistent loading, unauthorized and suspended states.

**Stage B — Core competition experience**
- Discover.
- Quiz or Competition Details.
- Live Discover.
- Results and rankings.

**Stage C — Participant identity and progression**
- Dashboard.
- Profile.
- Assessment period model and assessment period standings specification.
- Points ledger and award rules.
- Progress level curve.
- Milestone definitions and evaluator.

**Stage D — Creator and governance visual transformation**
- Creator Studio.
- Reviewer workspace.
- Moderator workspace.
- Admin console.
- Community.

**Stage E — Verification**
- Desktop/mobile visual review.
- Accessibility and reduced motion.
- Full auth/authorization matrix.
- Existing workflow regression.
- Trusted scoring/progression tests.
- Build, unit, security and browser E2E.

## 10. Release gates

Do not ship progression UI as live until its source of truth, persistence, award rules, idempotency, abuse controls and tests exist. Do not ship assessment period rankings until the aggregation formula and correction rules are approved. Do not replace existing quiz or competition scoring. Do not claim a phase is complete until it is implemented and verified.
