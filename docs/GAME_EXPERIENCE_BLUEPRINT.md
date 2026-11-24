# QUIZARE — Competitive Game Experience Blueprint

**Product direction: CONFIRMED — Competitive quiz game**  
**Primary identity:** A competitive quiz game with seasons, levels, XP, achievements, player profiles, tournaments and leaderboards.  
**Core promise:** Choose a discipline. Enter a competition. Prove your knowledge. Build your competitive legacy.

This is not a conventional quiz website with gamification widgets added to it. The game experience is the product's primary interaction model. Existing quiz, tournament, review, moderation, account and backend capabilities remain the functional foundation.

## 1. Product pillars

1. **Competition first.** Tournaments, matches, results and rankings are the central loop.
2. **Persistent player identity.** Every member has a player profile and a visible competitive history.
3. **Long-term progression.** XP, levels, achievements and seasons reward continued participation.
4. **Skill and fairness.** Tournament outcomes are based on the existing server-authoritative quiz scoring and tie-break rules—not lifetime XP, profile level or cosmetic status.
5. **Instant orientation.** The interface should communicate what is live, what is next and what the player can do without lengthy reading.
6. **Game-native UI.** Lobby, match, result, ranking and profile screens should feel like parts of one game, not disconnected website pages.
7. **No duplicate controls.** A discipline selector appears once in a context; search and status filters do not repeat it.
8. **Preserve functionality.** This is a full experience redesign, not permission to remove or weaken current workflows or APIs.

## 2. Core game loop

**Discover → Choose discipline → Enter tournament lobby → Register / prepare → Play match → Receive verified result → Earn progression → Review rankings → Return for the next competition.**

The loop must work for a first-time visitor and a returning player:
- Visitors can explore public competitions and understand how to join.
- Registration and personal participation require authentication and current eligibility.
- Returning players land on a personalized player hub with the next relevant action.
- The game always distinguishes an upcoming event, an open registration, a live match and a completed/finalized result.

## 3. Game world and navigation model

### Primary destinations
- **Arena:** public game hub and tournament discovery.
- **My Game / Player Hub:** personalized home, next match, registrations, recent results and progression.
- **Rankings:** season, tournament and other supported leaderboard views.
- **Player Profile:** identity, level, XP, achievements, history and public competitive record.
- **Create:** quiz/tournament creation entry point for authenticated, verified members.
- **Governance:** creator pipeline, reviewer, moderator and administrator workspaces, shown only to authorized users.
- **Community:** existing discussion features.

Account controls, including Sign out, must be obvious on desktop and mobile. The live match hides unrelated global navigation.

### Game vocabulary
- Arena: central hub.
- Discipline: subject/category.
- Tournament: organized competition.
- Lobby: pre-match details and registration.
- Match / Live Arena: active timed quiz.
- Results: verified outcome.
- Season: time-bounded progression/ranking cycle configured by the product.
- XP: progression currency/experience points, not competition score.
- Level: persistent player progression tier derived from XP.
- Achievement: criteria-based milestone.
- Player Profile: persistent player identity and record.
- Rankings: competitive standings for a defined scope.

Do not rename backend entities or API resources solely to match these labels.

## 4. Seasons, XP, levels and achievements

### Seasons
Seasons create a shared competitive chapter with a start/end window and a defined ranking scope. The product must support:
- Current season identity and dates.
- Season participation/progression summary.
- Season leaderboard based on a clearly defined competitive metric.
- Past season archive and final standings.
- Season transition state: active, ending, finalized, archived.

Season duration and rules must be configurable; do not hardcode a cadence or invent season rewards. The season system must not reset a player's permanent account history, total XP, lifetime achievements or all-time record.

### XP
XP rewards engagement and progression, not tournament placement itself. Award only for explicitly defined, server-verified events. Candidate events include completing an eligible competition, achieving a high-accuracy milestone, completing a first match, or reaching a participation milestone. Exact XP values and anti-farming caps must be approved in a separate balancing table before implementation.

Rules:
- XP is written/calculated by the trusted backend only.
- Never award XP from a client-side button, timer, route visit or unverified result.
- Prevent duplicate awards through idempotent event identifiers.
- Define eligibility, caps, reversals and audit history for each XP event.
- Do not award XP for abandoned/invalid attempts unless an explicit rule says so.
- XP never changes a tournament's score or rank.

### Levels
Levels are derived from lifetime XP using a versioned progression curve. The curve must be documented and tested before activation. A player's level is persistent and does not reset when a season ends. Avoid pay-to-win or performance advantages from level.

### Achievements
Achievements are explicit, criteria-based milestones, for example first completed tournament, consecutive participation, accuracy milestone or discipline breadth. This list is illustrative, not final. Each achievement needs:
- Stable ID and display metadata.
- Clear eligibility and threshold.
- Whether it is one-time, repeatable or seasonal.
- Server-side award condition.
- Award timestamp and source event.
- Optional rarity/visual treatment only when justified by real award counts.

Do not fabricate achievements or show locked/unlocked states without persisted criteria and data.

### Streaks and daily engagement
Streaks are optional supporting mechanics, not the central competition. If introduced, define timezone, qualifying event, grace behavior and missed-day rules. No punitive mechanics, manipulative notifications or streak loss pressure. Do not introduce streaks before product rules are approved.

## 5. Competitive integrity and leaderboard separation

These systems must remain distinct:

| System | What it measures | Authority |
|---|---|---|
| Match score | Performance in one quiz/tournament | Existing trusted scoring engine |
| Tournament rank | Relative placement in that competition | Finalized server results and tie-break rules |
| Season standing | Performance across the configured season | Explicit season aggregation rule |
| XP | Eligible progression events | Trusted XP ledger |
| Level | Lifetime XP progression tier | Versioned level curve |
| Achievements | Milestones met | Trusted achievement evaluator |
| Profile record | Player's persistent history | Trusted profile/result records |

Season leaderboard aggregation must be explicitly designed: eligible competitions, points/placement formula, treatment of ties, disqualifications, incomplete events and late result corrections. Do not silently equate season standing with XP. A separate balancing/product decision is required before the season ranking formula goes live.

No lifetime XP or level can be used as a substitute for tournament score, and no unfinalized result can be presented as final.

## 6. Visual and interaction direction

### Identity
- Deep forest #172D29.
- Forest green #254B40 / #31584D.
- Warm amber #F3B76B.
- Warm off-white #FBFAF6.
- Muted sage #A9C5B3.
- Quiet neutral borders and secondary text.

### Feel
Premium competitive game, not a cartoon arcade and not an enterprise dashboard. Use distinctive competition artwork, clear match-state treatments, player identity, podiums, progression bars and meaningful transitions. Keep motion short, purposeful and reduced-motion aware.

### Screen behavior
- Arena: game lobby and tournament discovery, not a marketing landing page.
- Tournament card: compact, scannable and action-oriented.
- Lobby: pre-match preparation.
- Live Arena: focused gameplay; no unrelated navigation or progression popups.
- Results: satisfying match conclusion with verified facts.
- Player Hub: personal game home, progression and next action.
- Profile: persistent player identity and record.
- Rankings: competitive standings with clear scope and finality.
- Creator/Governance: operational workspaces retain function but share the visual language.

### Redundancy rules
- One discipline selection control per discovery context.
- Do not repeat the subject list in a second filter row.
- Search and status controls remain compact; advanced filters live behind one control.
- Do not repeat the same page message in multiple headings.
- Never invent player counts, match states, season timers, XP, achievements, prizes or rankings.

## 7. Player journey and screen map

1. **Public Arena:** discover disciplines and tournaments.
2. **Tournament Lobby:** inspect rules, timing, eligibility and registration.
3. **Sign-in / verification:** authenticate only when an action requires it; preserve a safe return destination.
4. **Registered player state:** see readiness and match timing.
5. **Live Match:** play the existing timed quiz experience.
6. **Results:** see verified personal performance and official status.
7. **Progression reveal:** receive eligible XP/level/achievement changes only after trusted evaluation.
8. **Rankings:** inspect tournament and season standing.
9. **Player Hub/Profile:** see upcoming matches, history and long-term record.
10. **Return loop:** discover the next relevant competition.

## 8. Existing capabilities that must remain

Preserve public/private tournament visibility, invite-code behavior, search/filtering, registration eligibility and deadlines, quiz creation and question editor, independent reviewer and moderator workflow, category proposals, governance, role assignment/revocation, suspension/reinstatement, audit history, discussions/reporting, timed question behavior, randomization, answer locking, reconnect behavior, FairPlay telemetry, server-authoritative scoring, tie-breaking and verified results. Payment and prize disbursement remain subject to the current beta scope and must not be re-enabled by this redesign.

## 9. Implementation sequence

**Stage A — Security and navigation foundation**
- Verify route/view access, role and assignment checks.
- Verify sign-out and clear stale private state.
- Add consistent loading, unauthorized and suspended states.

**Stage B — Core competition experience**
- Arena.
- Tournament Lobby.
- Live Arena.
- Results and rankings.

**Stage C — Player identity and progression**
- Player Hub.
- Player Profile.
- Season model and season standings specification.
- XP ledger and award rules.
- Level curve.
- Achievement definitions and evaluator.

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

Do not ship progression UI as live until its source of truth, persistence, award rules, idempotency, abuse controls and tests exist. Do not ship season rankings until the aggregation formula and correction rules are approved. Do not replace existing tournament scoring. Do not claim a phase is complete until it is implemented and verified.
