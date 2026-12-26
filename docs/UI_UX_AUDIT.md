# QUIZARE — UI/UX Audit

**Audit date:** 26 December 2026  
**Baseline:** `main` at the time of this audit  
**Scope:** source-level review of the application shell, navigation, Home, Discovery, Dashboard, Quiz Details, Creator/Sponsor management, Live Arena and shared styling.  
**Evidence limit:** this is a source and automated-test review. It is not a live production visual inspection, usability study, accessibility certification or screenshot-based review across every viewport.

## Executive assessment

QUIZARE has a coherent visual identity and a responsive foundation. Its strongest areas are the brand system, the challenge-lobby direction, consistent surface styling and the separation of the trusted live-arena experience from the general application shell.

The main UX risk is not a lack of visual design. It is inconsistency between what the interface asks users to do, what the application actually does, and what automated browser tests currently verify. The failed browser run on 26 December reinforces that concern.

## Findings

### P0 — Fix before declaring the experience stable

1. **Authenticated navigation acceptance**
   - Desktop navigation exposes a short account-name action and a sign-out control.
   - Compact navigation places account/profile and sign-out actions inside the expandable mobile menu.
   - Browser tests were using inconsistent account selectors and, in compact layouts, sometimes asserted controls while the menu was closed.
   - Remediation: use the visible responsive sign-out action as the authenticated-session signal, opening the compact menu before asserting it. Do not weaken role or authorization assertions.

2. **Administrator preview journey**
   - The arena deliberately presents a confirmation screen before starting an isolated preview.
   - The existing browser test expected the in-session preview banner and first question immediately after navigation, without pressing the explicit Start preview action.
   - The in-session header did not expose the test's expected dedicated preview test ID.
   - Remediation: test the confirmation step, explicitly start preview, and expose a stable preview-state marker only while the session is an administrator preview.

3. **Responsive browser proof**
   - The existing CI matrix covers desktop, tablet and mobile, but a passing test count does not itself prove that every major page has been visually reviewed.
   - Remediation: retain browser checks for the real workflows and add systematic visual/overflow review at 320, 360, 390 and 430px, tablet and desktop, in both themes.

### P1 — Improve during release preparation

1. **Status readability**
   - The shared status pill used a 9px font with relatively wide tracking.
   - Remediation: increase to 10px, slightly increase line-height and padding, and reduce tracking to improve legibility while retaining the compact visual style.

2. **Creator workspace hierarchy**
   - Creation, saved drafts, question editing, review changes and sponsor management are distinct tasks sharing a workspace.
   - Remediation: make the active task, progress, next action and save state consistently visible. Keep destructive actions visually distinct and confirm irreversible removals.

3. **Sponsor management**
   - The panel now validates HTTPS website URLs and uploaded logos before adding a sponsor and uses the authoritative API response after saving.
   - Remediation: visually verify logo previews, edit/remove flows, save confirmation, sponsor counts and the public details-page presentation after reload. Standardize logo containers and prevent long sponsor names from creating uneven layouts.

4. **Challenge details**
   - The page includes a public “Supported by” sponsor section when valid sponsor records are returned.
   - Remediation: keep sponsor presentation subordinate to challenge title, status, schedule and participation action. Verify sponsor records in a fresh signed-out session as well as an authenticated session.

5. **Live Arena feedback**
   - The trusted API remains authoritative for attempt timing and scoring.
   - Remediation: browser-test the distinction between answer selected, submission pending, server accepted, timeout, reconnect, completion and dispute states. Ensure each state has an accessible announcement and clear next action.

6. **Typography and touch interaction**
   - The compact editorial scale is consistent with the design direction, but metadata and status text need review at actual device sizes.
   - Remediation: preserve comfortable reading sizes for question stems, answers, lesson content and form instructions. Do not reduce touch-target geometry to fit denser layouts.

7. **Accessibility**
   - Remediation: test keyboard-only navigation, visible focus, modal focus restoration, screen-reader announcements, contrast in both themes, reduced motion, accessible names and text resizing.

## Screen-by-screen review

| Screen | Current strengths | Remaining work |
|---|---|---|
| Home | Distinctive hero, brand treatment and clear entry points | Sharpen first-visit explanation and primary action hierarchy |
| Discovery | Featured challenge, search, filters, empty states and challenge cards | Validate filter combinations and simplify card metadata hierarchy |
| Dashboard | Clear participation and results direction | Verify loading, empty, error and long-history states |
| Quiz details | Challenge information and sponsor section are present | Validate action priority, schedule clarity, sponsor visibility and direct-link recovery |
| Creator workspace | Multi-step challenge creation and draft editing | Improve task hierarchy and consistent save/recovery feedback |
| Sponsor manager | Upload, validation, draft list and authoritative save response | Verify preview/edit/remove/reorder and mobile layout |
| Review workspace | Role-specific review workflow | Verify queue density, decision feedback and keyboard operation |
| Admin & governance | Role-separated administrative surfaces | Improve information hierarchy and audit-history navigation |
| Live Arena | Dedicated focused interface; server-authoritative timer | Validate all answer/network/timeout/result states with real browser journeys |
| Results | Verified result and leaderboard concepts | Validate empty, pending, disputed, tied and finalized states |

## Responsive and theme acceptance matrix

Before release, inspect the following combinations with actual screenshots and interaction:

- Widths: 320, 360, 390, 430, tablet portrait/landscape and desktop.
- Themes: light and dark.
- Roles: signed-out visitor, participant, creator, reviewer, moderator and administrator where applicable.
- States: loading, empty, success, validation error, API error, offline/reconnect, permission denied and long content.
- Checks: no unintended horizontal overflow, no clipped controls, no overlapping sticky elements, readable text, visible focus, touch targets, and no loss of essential actions.

## Changes made on main during this audit

- Responsive browser sign-in helpers now open the compact navigation before asserting its sign-out action, and use exact accessible names.
- Administrator preview browser acceptance now follows the explicit confirmation and Start preview sequence.
- The live-arena header exposes a dedicated `admin-preview-banner` test ID only during an administrator preview session.
- Shared status pills have slightly larger text, improved line-height and padding, and reduced letter spacing.

## Verification status

The previous CI run on `2962ced` passed the TypeScript, unit, security, migration and build job but failed the Playwright job: 64 passed, 12 failed and 14 were skipped. The failures were concentrated in sign-in/navigation acceptance and the administrator-preview journey.

A new CI run was triggered by the changes above. Its final result must be recorded after the workflow completes. Do not treat these source changes as proof of production deployment or live visual acceptance.

## Release recommendation

Keep the UI work focused on task clarity, responsive consistency and trustworthy state feedback. Avoid a broad redesign until the current browser journeys are stable. The next visual review should be screenshot-led and should cover both themes and all required viewport sizes.
