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
