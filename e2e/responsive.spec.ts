import { expect, test } from '@playwright/test';

const viewports = [
  { width: 320, height: 740 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];

for (const viewport of viewports) {
  test(`homepage and discovery fit a ${viewport.width}px viewport`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Where professional knowledge becomes real-world progress/ })).toBeVisible();

    const homeOverflow = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(homeOverflow.scrollWidth, 'homepage must not scroll horizontally').toBeLessThanOrEqual(homeOverflow.width + 1);

    await page.getByRole('button', { name: /Explore challenges/i }).first().click();
    await expect(page.getByRole('heading', { name: /Find a knowledge challenge\./i }).first()).toBeVisible();

    const discoveryOverflow = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(discoveryOverflow.scrollWidth, 'discovery must not scroll horizontally').toBeLessThanOrEqual(discoveryOverflow.width + 1);
  });
}
