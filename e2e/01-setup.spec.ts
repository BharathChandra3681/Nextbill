import { expect, test } from '@playwright/test';
import { E2E_EMAIL, E2E_PASSWORD, login } from './helpers';

test('first run only creates the login; the company profile is built in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/setup/);
  await expect(page.getByRole('heading', { name: 'Create your login' })).toBeVisible();
  await page.getByLabel('Email').fill(E2E_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByLabel('Confirm password').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Create login' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  // Company profile, logo and CIN are already there
  await page.goto('/settings/company');
  await expect(page.getByLabel('Legal name')).toHaveValue('Ziensys IT Solution Private Limited');
  await expect(page.getByLabel('CIN')).toHaveValue('U62013TS2026PTC218595');
  await expect(page.getByLabel('State')).toHaveValue('36');
  await expect(page.getByRole('img', { name: 'logo' })).toBeVisible();

  // Bank accounts are optional; the e2e suite adds INR and USD accounts for later tests
  for (const [label, currency, extra] of [
    ['HDFC current (INR)', 'INR', { ifsc: 'HDFC0001234' }],
    ['HDFC EEFC (USD)', 'USD', { swift: 'HDFCINBB' }],
  ] as const) {
    const r = await page.request.post('/api/bank-accounts', {
      headers: { 'X-Requested-With': 'billing-app' },
      data: {
        label,
        accountName: 'Ziensys IT Solution Private Limited',
        bankName: 'HDFC Bank',
        accountNumber: '50200012345678',
        currency,
        isDefaultForCurrency: true,
        isActive: true,
        ...extra,
      },
    });
    expect(r.ok()).toBe(true);
  }

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await login(page);
});
