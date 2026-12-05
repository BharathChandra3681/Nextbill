import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.describe('phone (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('Simple mode makes an invoice on a phone', async ({ page }) => {
    await login(page);
    await page.locator('header').getByRole('link', { name: 'New invoice' }).click();
    await expect(page.getByRole('tab', { name: 'Simple' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('combobox', { name: 'Client name' }).fill('Acme');
    await page.getByRole('option', { name: /Acme Pune/ }).click();
    await expect(page.getByText(/GSTIN 27AAPFU0939F1ZV/)).toBeVisible();
    await page.getByRole('combobox', { name: 'Line 1 description' }).fill('IT consulting');
    await page.getByRole('option', { name: /IT consulting/ }).click();
    await page.getByLabel('Line 1 quantity').fill('10');
    await page.getByLabel('Line 1 rate').fill('2500');
    await expect(page.getByTestId('simple-total')).toHaveText('₹29,500.00'); // 25,000 + IGST 18%
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole('tab', { name: 'View paper' }).click();
    await expect(page.getByText('TAX INVOICE')).toBeVisible();
    await expect(page.getByText('₹29,500.00').first()).toBeVisible();
  });
});

test('security: CSRF header, upload rules, activity log', async ({ page }) => {
  await login(page);
  // Mutations without X-Requested-With are refused
  const noCsrf = await page.request.post('/api/clients', { data: { displayName: 'X' } });
  expect(noCsrf.status()).toBe(403);
  // SVG uploads are refused (PNG/JPEG only)
  const svg = await page.request.post('/api/files/logo', {
    headers: { 'X-Requested-With': 'billing-app' },
    multipart: {
      file: {
        name: 'logo.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      },
    },
  });
  expect(svg.status()).toBe(400);
  // Over 1 MB is refused
  const big = await page.request.post('/api/files/logo', {
    headers: { 'X-Requested-With': 'billing-app' },
    multipart: { file: { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(1024 * 1024 + 10) } },
  });
  expect(big.status()).toBe(400);
  // Security headers
  const h = await page.request.get('/api/health');
  expect(h.headers()['x-content-type-options']).toBe('nosniff');
  expect(h.headers()['content-security-policy']).toContain("default-src 'self'");

  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page.getByText(/Logged in from/).first()).toBeVisible();
  await page.getByLabel('Entity').selectOption('document');
  await expect(page.getByText(/issued to/).first()).toBeVisible();
});
