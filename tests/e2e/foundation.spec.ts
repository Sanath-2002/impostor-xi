import { expect, test } from '@playwright/test';

test('the production frontend renders without an HTTP backend at 320px', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route((url) => url.origin !== baseURL, (route) => route.abort());

  await page.goto('/');
  await expect(page).toHaveTitle('Impostor XI');
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]'))
    .toHaveAttribute('content', /script-src 'self'/u);
  const heading = page.getByRole('heading', { level: 1, name: 'Impostor XI' });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveCSS('font-weight', '900');

  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalScroll).toBe(false);
});
