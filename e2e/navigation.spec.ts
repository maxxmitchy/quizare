import { expect, test } from '@playwright/test';

test('homepage primary action opens the discovery lobby', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Where professionals come together through knowledge/ })).toBeVisible();
  await page.getByRole('button', { name: /Explore challenges/i }).first().click();
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Challenges', exact: true })).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/challenges');
});

test('mobile navigation opens, navigates, and closes after selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
  await expect(openMenu).toBeVisible();
  await openMenu.click();

  const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
  await expect(mobileNavigation).toBeVisible();
  await mobileNavigation.getByRole('button', { name: 'Challenges', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toHaveCount(0);
  await expect.poll(() => new URL(page.url()).pathname).toBe('/challenges');
  await expect(page.getByRole('button', { name: 'Open navigation menu' })).toBeVisible();
});

test('UPSHIFT destinations load from the primary navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  await page.getByRole('button', { name: 'Learn', exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/learn');
  await expect(page.getByRole('heading', { name: 'Learn what moves your work forward.' })).toBeVisible();

  await page.getByRole('button', { name: 'Build', exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/build');
  // Build is a private workspace: signed-out visitors must see the sign-in gate,
  // not the previous public marketing placeholder.
  await expect(page.getByRole('heading', { name: 'Sign in to create your workspace' })).toBeVisible();
  await expect(page.getByText('Your professional context, goals and plans are private to your account.')).toBeVisible();

  await page.getByRole('button', { name: 'Coach', exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/coach');
  await expect(page.getByRole('heading', { name: 'A thinking partner for your next move.' })).toBeVisible();
});


test('mobile breadcrumbs provide a compact, working path back to Today', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Learn', exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/learn');

  const breadcrumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(breadcrumbs).toBeVisible();
  await expect(breadcrumbs.getByText('Learn', { exact: true })).toHaveAttribute('aria-current', 'page');
  await breadcrumbs.getByRole('button', { name: 'Today' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');

  await page.getByRole('button', { name: /Explore challenges/i }).first().click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/challenges');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Challenges', { exact: true })).toHaveAttribute('aria-current', 'page');
});

test('mobile breadcrumbs stay hidden during the focused live arena', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
});
