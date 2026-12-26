import { expect, test } from '@playwright/test';

const viewports = [
  { width: 320, height: 740 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
];

for (const viewport of viewports) {
  test(`homepage and discovery fit a ${viewport.width}px viewport in both themes`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium-desktop', 'The explicit viewport matrix runs once in desktop Chromium; device projects cover their native profiles.');
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Where professionals come together through knowledge/ })).toBeVisible();
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await page.screenshot({ path: testInfo.outputPath(`phase10-home-light-${viewport.width}.png`), fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await page.screenshot({ path: testInfo.outputPath(`phase10-home-dark-${viewport.width}.png`), fullPage: true });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));

    const homeOverflow = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(homeOverflow.scrollWidth, 'homepage must not scroll horizontally').toBeLessThanOrEqual(homeOverflow.width + 1);

    await page.getByRole('button', { name: /Explore challenges/i }).first().click();
    await expect(page.getByRole('heading', { name: /Find a knowledge challenge\./i }).first()).toBeVisible();
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await page.screenshot({ path: testInfo.outputPath(`phase10-discovery-light-${viewport.width}.png`), fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await page.screenshot({ path: testInfo.outputPath(`phase10-discovery-dark-${viewport.width}.png`), fullPage: true });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));

    const discoveryOverflow = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(discoveryOverflow.scrollWidth, 'discovery must not scroll horizontally').toBeLessThanOrEqual(discoveryOverflow.width + 1);
  });
}
