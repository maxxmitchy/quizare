import { expect, test } from '@playwright/test';

test('homepage primary action opens the discovery lobby', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Where professionals come together through knowledge/ })).toBeVisible();
  await page.getByRole('button', { name: /Explore challenges/i }).first().click();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Discover', exact: true })).toBeVisible();
});

test('mobile navigation opens, navigates, and closes after selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
  await expect(openMenu).toBeVisible();
  await openMenu.click();

  const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect(mobileNavigation).toBeVisible();
  await mobileNavigation.getByRole('button', { name: 'Discover', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open navigation menu' })).toBeVisible();
});

test('standalone Learn library shows a working breadcrumb back to Home', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
  await mobileNavigation.getByRole('button', { name: 'Learn', exact: true }).click();

  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(breadcrumb).toBeVisible();
  await expect(breadcrumb.getByText('Learn', { exact: true })).toBeVisible();
  const back = breadcrumb.getByRole('button', { name: 'Back to Home' });
  await expect(back).toBeVisible();
  await back.click();
  await expect(page.getByRole('heading', { name: /Where professionals come together through knowledge/ })).toBeVisible();
});

test('empty homepage shows interactive 3-question hero preview without duplicate empty placeholders', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Isolate the empty-state contract from shared emulator fixtures or live discovery data.
  await page.route('**/v1/discovery/challenges**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], featured: null, nextCursor: null }),
    });
  });
  await page.goto('/');

  const preview = page.getByTestId('hero-interactive-preview');
  await expect(preview).toBeVisible();
  await expect(page.getByRole('heading', { name: /Where professionals come together through knowledge\./i })).toHaveAttribute('id', 'quizare-hero-heading');
  await expect(page.locator('#quizare-live-preview')).toContainText('Try the live format');
  const guideArrow = page.getByTestId('hero-preview-guide-arrow');
  await expect(guideArrow).toBeVisible();
  await expect(guideArrow).toHaveAttribute('data-stage', 'idle');
  await expect(guideArrow).toContainText('Pick an answer to start');
  await expect(page.getByText('The next challenge is taking shape.')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Knowledge worth engaging with.' })).toHaveCount(0);

  const idleBox = await guideArrow.boundingBox();
  expect(idleBox).not.toBeNull();

  // Stage 1 (idle): clicking focuses the first answer choice inside the sample preview card.
  await guideArrow.click();
  const firstOption = preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first();
  await expect(firstOption).toBeFocused();

  // Stage 2 (feedback): arrow shifts right & updates label; clicking focuses Next question.
  await firstOption.click();
  await expect(guideArrow).toBeVisible();
  await expect(guideArrow).toHaveAttribute('data-stage', 'feedback');
  await expect(guideArrow).toContainText('See why & move on');
  const nextQuestionBtn = preview.getByRole('button', { name: /Next question/i });
  await expect(nextQuestionBtn).toBeVisible();
  await guideArrow.click();
  await expect(nextQuestionBtn).toBeFocused();
  await nextQuestionBtn.click();

  // Stage 3 (timed): Q2 activates live countdown clock and arrow shifts over top-right clock.
  await expect(preview.getByLabel(/seconds remaining/i)).toBeVisible();
  await expect(guideArrow).toHaveAttribute('data-stage', 'timed');
  await expect(guideArrow).toContainText('Beat the clock');
  await expect.poll(async () => (await guideArrow.boundingBox())?.x ?? 0).toBeGreaterThan(idleBox!.x + 15);
  await guideArrow.click();
  const q2FirstOption = preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first();
  await expect(q2FirstOption).toBeFocused();
  await q2FirstOption.click();
  await preview.getByRole('button', { name: /Next question/i }).click();

  // Q3 -> View summary -> Stage 4 (complete): arrow flips up-left toward Explore challenges.
  await preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first().click();
  await preview.getByRole('button', { name: /View summary/i }).click();

  const summary = page.getByTestId('hero-preview-summary');
  await expect(summary).toBeVisible();
  await expect(guideArrow).toHaveAttribute('data-stage', 'complete');
  await expect(guideArrow).toContainText('Ready for the real thing?');
  await expect.poll(async () => (await guideArrow.boundingBox())?.x ?? 999).toBeLessThan(idleBox!.x);
  await guideArrow.click();
  await expect(page.getByRole('button', { name: /Explore challenges/i }).first()).toBeFocused();

  await expect(summary.getByRole('button', { name: /Play another round/i })).toBeVisible();

  await summary.getByRole('button', { name: /Open Learn library/i }).click();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Learn', { exact: true })).toBeVisible();
});

test('hero preview guide arrow moves across all activity stages on desktop and aligns cleanly on tablet', async ({ page }) => {
  await page.route('**/v1/discovery/challenges**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], featured: null, nextCursor: null }),
    });
  });

  // Desktop: guide cue bridges left copy to right card and moves vertically/horizontally per stage.
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/');
  const desktopArrow = page.getByTestId('hero-preview-guide-arrow');
  const preview = page.getByTestId('hero-interactive-preview');
  await expect(desktopArrow).toBeVisible();
  await expect(desktopArrow).toHaveAttribute('data-stage', 'idle');

  const [desktopIdleBox, desktopPreviewBox] = await Promise.all([
    desktopArrow.boundingBox(),
    preview.boundingBox(),
  ]);
  expect(desktopIdleBox).not.toBeNull();
  expect(desktopPreviewBox).not.toBeNull();
  expect(desktopIdleBox!.x + desktopIdleBox!.width).toBeLessThanOrEqual(desktopPreviewBox!.x + 12);

  await desktopArrow.click();
  const q1Option = preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first();
  await expect(q1Option).toBeFocused();

  // Answer Q1 -> feedback stage moves arrow lower toward the explanation & Next bar.
  await q1Option.click();
  await expect(desktopArrow).toHaveAttribute('data-stage', 'feedback');
  await expect.poll(async () => (await desktopArrow.boundingBox())?.y ?? 0).toBeGreaterThan(desktopIdleBox!.y + 15);
  const desktopFeedbackBox = await desktopArrow.boundingBox();
  expect(desktopFeedbackBox).not.toBeNull();

  // Advance to Q2 -> timed stage moves arrow higher toward the countdown clock.
  await preview.getByRole('button', { name: /Next question/i }).click();
  await expect(desktopArrow).toHaveAttribute('data-stage', 'timed');
  await expect.poll(async () => (await desktopArrow.boundingBox())?.y ?? 9999).toBeLessThan(desktopFeedbackBox!.y - 25);

  // Finish Q2 & Q3 -> complete stage glides arrow left beneath Explore challenges.
  await preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first().click();
  await preview.getByRole('button', { name: /Next question/i }).click();
  await preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first().click();
  await preview.getByRole('button', { name: /View summary/i }).click();
  await expect(desktopArrow).toHaveAttribute('data-stage', 'complete');
  await expect.poll(async () => (await desktopArrow.boundingBox())?.x ?? 9999).toBeLessThan(desktopIdleBox!.x - 100);
  await desktopArrow.click();
  await expect(page.getByRole('button', { name: /Explore challenges/i }).first()).toBeFocused();

  // Replay transitions smoothly back to timed stage.
  await preview.getByRole('button', { name: /Play another round/i }).click();
  await expect(desktopArrow).toHaveAttribute('data-stage', 'timed');

  // Tablet: guide cue sits tightly above the centered preview card within its horizontal bounds.
  await page.setViewportSize({ width: 768, height: 1024 });
  const tabletArrow = page.getByTestId('hero-preview-guide-arrow');
  await expect(tabletArrow).toBeVisible();
  const [tabletArrowBox, tabletPreviewBox] = await Promise.all([
    tabletArrow.boundingBox(),
    preview.boundingBox(),
  ]);
  expect(tabletArrowBox).not.toBeNull();
  expect(tabletPreviewBox).not.toBeNull();
  expect(tabletArrowBox!.y + tabletArrowBox!.height).toBeLessThanOrEqual(tabletPreviewBox!.y + 12);
  expect(tabletArrowBox!.x + tabletArrowBox!.width).toBeLessThanOrEqual(tabletPreviewBox!.x + tabletPreviewBox!.width + 4);
});


