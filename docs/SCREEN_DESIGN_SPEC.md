# QUIZARE — Product Screen Design Specification

**Companion:** [Product Experience Blueprint](./GAME_EXPERIENCE_BLUEPRINT.md)  
**Direction:** A professional knowledge and engagement platform, beginning with pharmacy and designed to expand across professions.  
**Scope:** Improve clarity, usability and consistency while preserving current features, backend contracts, permissions and security boundaries.

This specification describes the current application experience and the standards for refining it. It must not be used to imply that future capabilities are already implemented.

## 1. Home — understand QUIZARE

Home introduces QUIZARE as a professional knowledge platform, not simply a quiz or competition website.

It should communicate:
- Professionals come together through knowledge, learning and participation.
- Pharmacy is the initial professional community.
- Knowledge challenges are a current way to participate.
- Other professional communities are a future expansion direction, not a claim of current availability.

Keep the primary action clear: explore available knowledge challenges. The page may feature live or registration-open challenges and verified results where real data exists. Do not fabricate activity, participant counts, rankings or recognition.

Avoid language that equates speed with professional competence. Timed questions are an interaction format, not a general measure of professional ability.

## 2. Discover — find available knowledge challenges

Discover is the current challenge-discovery experience.

**Hierarchy**
1. Compact page title and concise explanation.
2. Featured live or registration-open challenge only when one exists.
3. Search and compact lifecycle filters.
4. One discipline selector.
5. Advanced filters for supported attributes.
6. Scannable challenge cards and clear empty states.

**Challenge cards**
- Discipline, title, difficulty and lifecycle state.
- Question count and timer where relevant.
- Participant count only when authoritative.
- Review status where available.
- Clear action: view details, enter a live challenge or view finalized results.
- Entry status must reflect current platform capability.

**Payment truthfulness**
- Real payments and prize disbursement are disabled in the current application.
- Never present configured entry fees as payable amounts or configured reward amounts as guaranteed or available payouts.
- If a challenge has a non-zero entry configuration, clearly state that paid entry is unavailable.
- Free participation may be labelled as such when the challenge is configured with no entry fee.
- Preserve existing configuration and filtering behavior unless a separate product decision changes it.

**Empty states**
- Distinguish no available challenges from no matches for the selected filters.
- Offer a legitimate next step such as clearing filters or returning later.
- Do not imply that a future feature or community is already available.

## 3. Challenge Details — before participation

Show:
- Challenge title, discipline, host and lifecycle state.
- Start time, registration deadline, question count, timer and relevant rules.
- Visibility and invitation requirements.
- Eligibility and registration state.
- Authoritative participant count where appropriate.
- One prominent action that reflects the actual lifecycle and the user's eligibility.

For challenges with paid-entry configuration, state clearly that paid entry is disabled and no real payment or payout is available. Any displayed fee or prize calculations must be unmistakably illustrative and must not look like a payable checkout or guaranteed reward.

Never expose answer keys, private invite secrets or restricted participant data.

## 4. Live Challenge — focused participation

Preserve the existing server-authoritative timer, answer locking, randomized question and option order, reconnect handling and FairPlay telemetry.

Visual hierarchy:
1. Challenge identity and question progress.
2. Clear countdown/timer.
3. Question content.
4. Accessible answer choices.
5. Submitted, locked or expired feedback.
6. Minimal connection and integrity status.

Keep global navigation and unrelated content out of the live experience. Timing transitions must preserve server semantics. Respect reduced-motion settings. Timed participation must not be presented as a comprehensive measure of professional competence.

## 5. Results — verified outcomes

Show:
- Completion and result finality state.
- Challenge identity.
- Verified score, accuracy, placement and tie-break explanation where supported.
- Personal performance summary.
- Question review only when permitted by lifecycle and access policy.
- Available recognition only after trusted backend evaluation.
- A clear next action: standings, profile or Discover.

Never present pending or unfinalized results as official final placements. Challenge results describe performance in that challenge; they are not professional qualifications or universal competence rankings.

## 6. Results and standings

Keep standings tied to a clearly identified challenge and its finalized, verified results.

Do not introduce assessment-period or cross-challenge rankings until their aggregation rules, correction handling and release gates have been approved and implemented. Points and levels must never be substituted for challenge scores.

## 7. My Activity

The signed-in participant view should prioritize:
- Registered challenges and relevant next actions.
- Recent verified results.
- Available participation history and recognition.
- Progression information only when its backend rules are active.

Empty states should explain what will appear and provide a useful next action, normally Discover. Do not fabricate upcoming challenges, registrations, scores, points, awards or activity.

## 8. Participant Profile

The authenticated profile may show:
- Display name and participant identity.
- Verified challenge history and results.
- Available recognition or progression backed by persisted records.
- Profile details the participant is allowed to manage.

Do not expose private account information, private challenge participation or moderation records to other users. Participation history and platform recognition must not be described as professional licences, qualifications or accredited CPD.

## 9. Contribute — create knowledge challenges

Retain the current creator workflow, fields, validation and review gates. Explain contribution as creating a quality knowledge challenge and question set.

- Keep the creator-to-assigned-independent-reviewer approval path explicit. Platform-wide moderation remains separate for safety, FairPlay, appeals and governance; there is no competition-level moderator approval.
- Preserve the current lifecycle and submission requirements.
- Do not imply that creating a challenge bypasses review.
- Paid-entry and prize configuration must remain clearly marked as unavailable for real transactions while payments are disabled.

## 10. Quality, review and governance

Reviewer workspaces must preserve assigned review scope, question/source inspection, flags, notes, approval and change-request actions.

Moderation and administration must preserve:
- Role and assignment authorization.
- Conflict-of-interest safeguards.
- FairPlay review and appeals.
- Category decisions.
- Role assignment/revocation and account controls.
- Audit history and least-privilege boundaries.

Keep operational controls distinct from participant-facing content.

## 11. Shared UX requirements

- One clear primary action per screen.
- Compact typography consistent with the established QUIZARE scale.
- Preserve the established palette and heading/body/technical fonts.
- Responsive desktop, tablet and mobile layouts.
- Consistent light and dark themes.
- Keyboard accessibility, semantic controls, visible focus and sufficient contrast.
- Reduced-motion support.
- Designed loading, empty, error, pending, unauthorized and suspended states.
- No dead controls, fabricated data or misleading capability claims.

## 12. Release and scope rules

- Audit existing behavior before changing it.
- Preserve current functionality unless a separately approved change explicitly alters it.
- Do not add community forums, CPD accreditation, professional networking, subscriptions, payments or other future capabilities as part of a messaging or visual refresh.
- Describe only implemented and available functionality in present tense.
- Verify relevant workflows, authorization, accessibility and responsive behavior before declaring a change complete.
