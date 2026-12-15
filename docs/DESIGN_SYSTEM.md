# QUIZARE Design System

**Status:** Foundation established; screen-by-screen adoption is part of Phase 10.
**Direction:** Confident, editorial, compact, calm and information-dense without sacrificing readability.

## Design reference and principles

The visual direction borrows the clarity of Stalkr's concise messaging, strong section hierarchy, focused cards and deliberate content grouping. It does not copy its brand identity or reproduce its smallest text choices.

1. **Hierarchy before compression.** Guide attention through scale, weight, contrast, spacing and grouping. Do not make every element smaller.
2. **Compact, not cramped.** Metadata can be small; questions, instructions, body copy and primary controls remain comfortably readable.
3. **One visual language.** Screens use the same semantic colors, surfaces, borders, radii, type roles and interaction states.
4. **Purposeful emphasis.** Deep forest green anchors primary brand actions; warm amber is an accent, not a competing primary color.
5. **Accessible by default.** Maintain visible focus, meaningful contrast, keyboard operation, reduced motion and usable touch targets.

## Typography

The existing font families are retained:
- **Plus Jakarta Sans:** display, page, section and card headings.
- **DM Sans:** body copy, labels, forms and general interface text.
- **JetBrains Mono:** timers, score values, IDs and technical/numeric readouts where fixed-width digits help.

| Role | Desktop | Mobile | Use |
|---|---:|---:|---|
| Display | 32–56px fluid | 32px+ fluid | Rare hero or major landing statement |
| Page title | 24–30px | 24px | One primary heading per screen |
| Section title | 18–22px | 18px | Major content groups |
| Card title | 16px | 15px | Card and list item headings |
| Body | 15–16px | 15px | Explanations, questions, instructions |
| Field label | 13px | 13px | Form labels and control descriptors |
| Helper | 12px | 12px | Supporting guidance and validation hints |
| Metadata | 10–11px | 11px | Timestamps, categories and secondary metadata |

The smallest roles must never carry essential instructions, decision text, quiz questions, error explanations or primary actions. Avoid long passages in uppercase. Use tabular numerals for scores, timers and aligned numeric data.

## Color and themes

Components consume semantic CSS variables, not one-off hex values:
- Canvas: page background.
- Surface / raised surface / soft surface: cards, panels and grouped content.
- Text / muted / subtle: three levels of text emphasis.
- Border / strong border: separation and component boundaries.
- Brand / brand hover / brand soft: primary brand actions and restrained brand emphasis.
- Accent / accent soft: secondary highlights and important non-destructive attention.
- Success, warning, danger and focus: explicit state and interaction feedback.

Light and dark values are defined in src/index.css under :root and .dark. Avoid hardcoded light-only neutral colors in newly migrated screens. Do not use color alone to communicate status.

## Layout, spacing and shape

Use a 4px base rhythm (4, 8, 12, 16, 24, 32, 40, 48). Prefer consistent page gutters and content widths. Use 12px control radius, 16px card radius, 20px larger panel radius, subtle borders and restrained shadows.

Avoid wrapping every small piece of information in its own card. Use whitespace, headings and dividers to create hierarchy.

## Interaction and accessibility

- Standard interactive targets should be at least 44×44px where practical; use .ui-control and .ui-icon-control for shared sizing. Do not shrink touch targets to make a dense layout fit.
- Every interactive element needs a visible focus state.
- Inputs need persistent labels; placeholder text is not a label.
- Dialogs must manage focus, Escape behavior and restoration appropriately.
- Respect prefers-reduced-motion; avoid motion that is required to understand state.
- Keep status text explicit and pair color with text/iconography.
- Preserve zoom and text resizing; do not disable browser scaling.
- Check contrast against the actual semantic surface in both themes.

## Responsive hierarchy

At 320–390px, prioritize the primary task, one clear page title, compact section headings and scannable metadata. Keep body text readable. Reduce decorative spacing and redundant metadata before reducing essential type. At tablet and desktop widths, increase whitespace and heading scale rather than simply stretching narrow mobile layouts.

Required review widths: 320, 360, 375, 390, 768, 1024, 1280 and 1440px. Review both light and dark themes.

## Adoption rules

1. Use semantic tokens and type roles for new or materially revised components.
2. Migrate by product surface and verify each surface; do not perform a risky global rewrite of every Tailwind class in one pass.
3. Replace hardcoded neutral palette values with semantic roles when touching a component, checking light and dark behavior.
4. Do not add new font families without a demonstrated product need.
5. Do not treat this foundation as proof of completed visual QA. Capture and inspect actual screenshots and run accessibility checks as each surface is migrated.