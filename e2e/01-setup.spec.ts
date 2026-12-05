import { expect, test } from '@playwright/test';
import { E2E_EMAIL, E2E_PASSWORD, login } from './helpers';

test('first-run setup wizard, then login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/setup/);

  // 1. Create login
  await page.getByLabel('Email').fill(E2E_EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
  await page.getByLabel('Confirm password').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Create login' }).click();

  // 2. Company profile
  await expect(page.getByRole('heading', { name: '2. Company profile' })).toBeVisible();
  await page.getByLabel('Legal name').fill('Ziensys Technologies Pvt Ltd');
  await page.getByLabel('CIN').fill('U62013TS2026PTC218595');
  await page.getByLabel('Address line 1').fill('12 MG Road');
  await page.getByLabel('City').fill('Bengaluru');
  await page.getByLabel('PIN code').fill('560001');
  await page.getByLabel('State').selectOption('29');
  await page.getByLabel('Email').fill('accounts@example.com');
  await page.getByRole('button', { name: 'Save and continue' }).click();

  // 3. Bank account
  await expect(page.getByRole('heading', { name: '3. Bank accounts (optional)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
  await page.getByRole('button', { name: '+ Add a bank account' }).click();
  await page.getByLabel('Label').fill('HDFC current (INR)');
  await page.getByLabel('Account name').fill('Ziensys Technologies Pvt Ltd');
  await page.getByLabel('Bank name').fill('HDFC Bank');
  await page.getByLabel('Account number').fill('50200012345678');
  await page.getByLabel('IFSC').fill('HDFC0001234');
  await page.getByRole('button', { name: 'Save account' }).click();
  await expect(page.getByText('HDFC current (INR)').first()).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  // 4. Email (skip)
  await expect(page.getByRole('heading', { name: '4. Email settings (optional)' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  // Log out, log back in
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await login(page);
});
