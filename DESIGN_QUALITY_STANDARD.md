# QUIZARE — Product Experience & Design Quality Standard

**Status:** Active product requirement  
**Applies to:** Every user-facing feature, workflow, and release  
**Product promise:** QUIZARE should feel premium because it is clear, trustworthy, fast, and genuinely easy to use—not because it is decorated.

## 1. Experience direction

Build a distinctive QUIZARE identity with the restraint and polish of excellent modern digital products. Study successful products for interaction quality and proven patterns, but do not copy their visual identity or add fashionable patterns without a user need.

The product must remain quiz-first: help a person discover a worthwhile competition, understand it, join or create it, participate confidently, and understand the outcome.

## 2. Non-negotiable principles

1. **Start with user intent.** Every screen has one clear primary purpose and an obvious next action.
2. **Reduce cognitive load.** Use plain language, progressive disclosure, sensible defaults, and the fewest decisions needed to complete a task.
3. **Earn trust.** Explain entry fees, prize calculations, eligibility, deadlines, review status, results, and account actions before users commit. Never imply a payment, result, or verification is complete when it is not.
4. **Keep the interface coherent.** Reuse navigation, spacing, typography, controls, feedback, and interaction patterns. Build on the established QUIZARE palette, typography, and light/dark themes.
5. **Design for real conditions.** Mobile-first, responsive, keyboard-accessible, tolerant of slow or interrupted connections, and efficient on modest devices. Avoid unnecessarily heavy media and scripts.
6. **Make every state intentional.** Design loading, empty, success, validation, error, offline, disabled, and permission-denied states—not only the ideal happy path.
7. **Respect attention.** No manipulative urgency, dark patterns, surprise fees, deceptive controls, or unnecessary notifications.
8. **Accessible by default.** Target WCAG 2.2 AA, with semantic controls, visible focus, readable contrast, keyboard operation, labels, status announcements, and comfortable touch targets.
9. **Consistency without rigidity.** Reuse familiar patterns, but adapt them when evidence shows a better solution for the task.
10. **Measure and iterate.** Use usability observations, support feedback, product analytics, and task completion evidence to improve the product continuously.

## 3. Reference standards and research

Use these as practical references, not as visual templates:

- GOV.UK Design System patterns: https://design-system.service.gov.uk/patterns/
- GOV.UK Design Principles: https://www.gov.uk/guidance/government-design-principles
- Nielsen Norman Group design-pattern guidance: https://www.nngroup.com/articles/design-pattern-guidelines/
- W3C Web Content Accessibility Guidelines: https://www.w3.org/TR/WCAG22/
- U.S. Web Design System maturity model: https://designsystem.digital.gov/maturity-model/

When reviewing a reference product, study a specific journey and ask: What is the user's goal? How many decisions are required? What feedback is provided? How are errors prevented and recovered from? What makes the experience trustworthy? Adapt only the useful pattern.

## 4. QUIZARE journey review matrix

Continuously inspect the complete journeys below, across participant, creator, reviewer, moderator, and administrator roles:

- First visit → understand QUIZARE → discover a relevant quiz.
- Search/filter → inspect quiz details → understand rules, fees, timing, and rewards.
- Sign up/sign in → verify email → complete profile → recover account.
- Public registration and private invitation acceptance.
- Creator: draft → questions → competition settings → rewards → appoint independent people → review → publish.
- Reviewer: assigned queue → inspect questions and sources → request changes or approve.
- Moderator: inspect governance and fairness → approve, reject, suspend, or escalate.
- Live arena: join on time → answer under timer → recover from network interruption → submit.
- Results: understand score, ranking, explanations, review status, and prize allocation.
- Question Store: search approved questions, contribute sourced material, review submissions, and import verified questions into a quiz draft.
- Dashboard and administration: find the next action and complete it safely.

## 5. Release quality gate

A user-facing feature is not complete merely because it compiles or looks attractive. Before marking it verified:

- [ ] The user goal and primary action are obvious without explanation.
- [ ] Copy is concise, specific, and understandable to a first-time user.
- [ ] The complete journey works from entry to successful completion.
- [ ] Loading, empty, error, offline, validation, and permission states are handled.
- [ ] No dead buttons, misleading links, hidden requirements, or unexplained status labels.
- [ ] Keyboard navigation, focus visibility, labels, contrast, and screen-reader feedback are checked.
- [ ] Layout is checked at 320, 360/375, 390, 768, 1024, and wide desktop widths.
- [ ] Light and dark themes are both reviewed.
- [ ] Relevant automated tests pass, and critical journeys receive browser-level testing.
- [ ] Performance and network behavior are reasonable on mobile connections.
- [ ] Sensitive actions, payments, eligibility, and results are explained and server-authoritative where required.
- [ ] The change is reviewed for consistency with the rest of the product.

Record any unverified item honestly; do not label a feature VERIFIED based on compilation alone.

## 6. Continuous improvement loop

For each major product area:

1. Inspect the current implementation and identify friction, inconsistency, and missing states.
2. Compare the journey with established UX patterns and relevant reference products.
3. Prioritize problems by user impact, frequency, severity, and effort.
4. Improve the full journey coherently rather than polishing isolated controls.
5. Run type checks, unit/security tests, and browser tests appropriate to the change.
6. Review responsive layouts, both themes, and all affected roles.
7. Record what changed, what was verified, and what still needs real-user validation.
8. Revisit the experience after new feedback or evidence; do not treat the first pass as final.

## 7. Evidence and honest limits

Design reviews and external references help identify likely improvements; they do not prove user acceptance. Validate important assumptions with real users and observed task completion. Track meaningful measures such as discovery-to-registration completion, successful first quiz creation, arena completion, failed/abandoned steps, support requests, repeat participation, and user-reported confidence. Collect only the data needed and respect user privacy.

Do not optimize for time spent in the product when the user could achieve their goal faster. Optimize for successful, trusted, repeatable outcomes.


## 8. Compact editorial mobile typography

QUIZARE uses a compact editorial type scale on viewports below 640px. The goal is to make challenge discovery, cards, dashboards, and navigation information-dense without reducing reading comfort or changing control geometry.

| Role | Mobile target | Guidance |
| --- | ---: | --- |
| Display / hero | 28–34px | Reserve for the primary landing-page statement. |
| Page title | 22px | One clear page-level heading. |
| Section title | 18px | Distinct but restrained section hierarchy. |
| Card title | 15px | Challenge, course, and content-card titles. |
| Body | 13–14px | Supporting copy and standard interface text. |
| Helper | 11px | Secondary guidance; avoid using for essential instructions. |
| Metadata | 10px | Dates, counts, labels, and compact status context. |

Use semantic typography roles (type-display, type-page-title, type-section-title, type-card-title, type-body, type-helper, type-meta, and type-eyebrow) wherever practical. Tailwind text-size utilities inherit the compact mobile scale; explicit one-off pixel sizes should be used only where the component has a documented reason.

Desktop typography remains independently scaled and must not be reduced as a side effect of mobile tuning. Preserve comfortable reading sizes for question stems, answer options, lesson content, explanations, form instructions, and other task-critical text. Never reduce touch-target dimensions to match smaller typography. Validate at 320px, 360px, 390px, and 430px widths, plus tablet and desktop, in both light and dark themes.