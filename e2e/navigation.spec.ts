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
  await expect(page.getByTestId('hero-preview-guide-arrow')).toBeVisible();
  await expect(page.getByText('The next challenge is taking shape.')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Knowledge worth engaging with.' })).toHaveCount(0);

  // Answer Q1 -> feedback -> Next question
  await preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first().click();
  await expect(preview.getByRole('button', { name: /Next question/i })).toBeVisible();
  await preview.getByRole('button', { name: /Next question/i }).click();

  // Q2 should activate the live countdown timer and advance to Q3
  await expect(preview.getByLabel(/seconds remaining/i)).toBeVisible();
  await preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first().click();
  await preview.getByRole('button', { name: /Next question/i }).click();

  // Q3 -> View summary -> inline completion card with next actions
  await preview.getByRole('group', { name: 'Sample answer choices' }).getByRole('button').first().click();
  await preview.getByRole('button', { name: /View summary/i }).click();

  const summary = page.getByTestId('hero-preview-summary');
  await expect(summary).toBeVisible();
  await expect(summary.getByRole('button', { name: /Play another round/i })).toBeVisible();

  await summary.getByRole('button', { name: /Open Learn library/i }).click();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Learn', { exact: true })).toBeVisible();
});

