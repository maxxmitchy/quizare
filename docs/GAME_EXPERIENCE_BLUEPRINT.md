# QUIZARE — Game Experience Blueprint

Status: Approved design direction and implementation specification.
Primary metaphor: Enter the arena. Choose a discipline. Compete.
Objective: Make QUIZARE feel like a focused competitive game, not a conventional content-heavy website.

## 1. Experience principles

1. Game hub, not website directory. Every screen makes the next meaningful action obvious.
2. Visual-first, concise copy. Strong hierarchy, short labels, purposeful status indicators and clear actions. Avoid explanatory paragraphs when a visual cue is enough.
3. No redundant controls. A subject is selected once and filters the arena. Never repeat the same subject selector in one viewport.
4. One control, one purpose. Search finds; status filters status; discipline selection filters subject.
5. Preserve the product. This is a presentation and interaction redesign. Do not remove or weaken existing functionality, workflows, data or security.
6. Competitive, not childish. Restrained game language, purposeful motion, progression and competition visuals. No cartoon mascots, noisy gradients or arcade clutter.
7. Fast orientation. Visitors understand what is available and how to enter without reading long introductions.
8. Mobile-first arena. No horizontal overflow or tiny controls.

## 2. Visual identity

- Deep forest #172D29: primary surfaces, navigation and strong text.
- Forest #254B40 and #31584D: active states, secondary surfaces and progress.
- Warm amber #F3B76B: primary actions and selected accents.
- Warm off-white #FBFAF6: light canvas.
- Muted sage #A9C5B3: supporting accents.
- Quiet neutral borders and muted text.

Style: premium, restrained, editorial game interface. Large concise headlines, short uppercase section markers, compact metadata, distinctive tournament cards. Motion is functional and respects reduced-motion preferences. Maintain accessible contrast and visible keyboard focus.

## 3. Shared game vocabulary

- Arena: public competition discovery hub.
- Discipline: top-level subject/category selection.
- Tournament or Challenge: an individual competition.
- Lobby: competition details and registration context.
- Live Arena: active timed quiz.
- Results: verified performance and standings.
- Player profile: member identity, history and progression.
- Rankings: verified leaderboard.
- Governance: creator, reviewer, moderator and admin workspaces.

Do not rename backend entities, API resources or domain states to match UI vocabulary.

## 4. Global navigation

Compact, context-aware navigation:
- Arena — public discovery.
- My Activity — signed-in player's personal hub.
- Create — authenticated creator entry point.
- Governance — only for eligible reviewer/moderator/admin accounts.
- Discussions — browsing where supported; authenticated participation actions.
- Account — profile and clearly visible Sign out.

Hide global chrome during the live timed arena. On mobile, use a compact menu or bottom navigation only if it reduces friction; do not duplicate navigation systems.

## 5. Gamification model

Gamification is the interaction language and visual structure, not merely XP counters added to a dashboard.

Journey: Arena → Discipline → Tournament Lobby → Live Arena → Results → Player Hub / Rankings.

Progression may include XP, levels, streaks, achievements and seasonal goals, but only when backed by server-verified events and persisted data.

Rules:
- XP is progression only; never substitute it for tournament score.
- Tournament standings continue to use existing verified scoring and tie-break rules.
- Do not reward speed in a way that overrides accuracy or competition scoring.
- Streaks encourage consistency without punitive loss mechanics.
- Achievements have explicit, testable criteria.
- Do not fabricate XP, badges, streaks, season data or countdowns. Use designed empty states until authoritative data exists.

## 6. Density and redundancy rules

- Never show the same subject list twice in one viewport.
- No subject carousel plus a duplicate category filter row.
- Search and status controls are compact and subordinate to competition cards.
- Advanced facets belong in one filter popover/drawer.
- Avoid multiple headings that repeat the same message.
- Cards show only decision-making metadata: discipline, lifecycle state, title, concise description, relevant schedule/deadline, authoritative participant count and correct primary action.
- No fake scarcity, fake counts, countdowns or prize pools.

## 7. Functional invariants

Preserve public discovery, public/private visibility, invite codes, supported search/filter behavior, quiz details, registration eligibility, email verification, creator lifecycle, reviewer/moderator separation, admin governance, suspension, category moderation, audit history, timed quiz behavior, answer locking, reconnect handling, FairPlay, server scoring/results/leaderboards, discussions/reporting and current payment-disabled beta constraints.

Any functional change requires a separate product decision.

## 8. Delivery sequence

1. Verify route access policy and close authentication gaps.
2. Add visible sign-out and protected-view loading/unauthorized states.
3. Build Arena hub.
4. Redesign Lobby and Live Arena as one competition journey.
5. Redesign Results, Player Hub and Rankings.
6. Redesign Creator and Governance workspaces without changing workflows.
7. Run responsive, accessibility, authorization and regression checks.

## 9. Definition of done

No duplicated subject selection; no protected workspace reachable anonymously; backend authorization remains authoritative; sign-out is discoverable on desktop/mobile; existing functions remain available to correct roles; desktop/mobile verified; no fabricated game data; typecheck, build, unit, security and browser tests pass.
