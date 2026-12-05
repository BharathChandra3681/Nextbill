import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('clients, projects, rate cards and settings', async ({ page }) => {
  await login(page);

  // Domestic client with GSTIN → state auto-filled
  await page.getByRole('link', { name: 'Clients' }).click();
  await page.getByRole('button', { name: 'New client' }).click();
  await page.getByLabel('Client name').fill('Acme Pune');
  await page.getByLabel('GSTIN').fill('27AAPFU0939F1ZV');
  await expect(page.getByLabel('State')).toHaveValue('27');
  await page.getByLabel('Email to').fill('ap@acme.in');
  await page.getByRole('button', { name: 'Save client' }).click();
  await expect(page.getByRole('heading', { name: /Acme Pune/ })).toBeVisible();

  // Foreign client with a rate card
  await page.getByRole('link', { name: 'Clients' }).click();
  await page.getByRole('button', { name: 'New client' }).click();
  await page.getByLabel('Foreign').check();
  await page.getByLabel('Client name').fill('Globex Inc');
  await page.getByLabel('Country').selectOption('US');
  await page.getByLabel('Email to').fill('ap@globex.com');
  await page.getByRole('button', { name: 'Save client' }).click();
  await expect(page.getByRole('heading', { name: /Globex Inc/ })).toBeVisible();
  await page.getByRole('tab', { name: /Rate card/ }).click();
  await page.getByRole('button', { name: 'Add role' }).click();
  await page.getByRole('textbox', { name: 'Role' }).fill('Technical Lead');
  await page.getByRole('textbox', { name: 'Rate', exact: true }).fill('45');
  await page.getByLabel('Overtime rate').fill('60');
  await page.getByLabel('Cap per period (units)').fill('176');
  await page.getByRole('button', { name: 'Save rate card' }).click();
  await expect(page.getByRole('cell', { name: '$45.00' })).toBeVisible();

  // Project with a milestone
  await page.getByRole('tab', { name: /Projects/ }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('Mobile app build');
  await page.getByLabel('PO number').fill('PO-2026-17');
  await page.getByLabel('Contract value (fixed price)').fill('30000');
  await page.getByRole('button', { name: 'Save project' }).click();
  await page.getByRole('link', { name: 'Mobile app build' }).click();
  await page.getByRole('button', { name: 'Add milestone' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('UAT sign-off');
  await page.getByLabel('or % of contract').fill('40');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: '$12,000.00' })).toBeVisible();

  // Clients list search
  await page.getByRole('link', { name: 'Clients' }).click();
  await page.getByLabel('Search').fill('globex');
  await expect(page.getByRole('link', { name: 'Globex Inc' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Acme Pune' })).toHaveCount(0);

  // Settings: numbering preview and tax mode
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'Numbering' }).click();
  await expect(page.getByText(/INV\/\d{4}-\d{2}\/0001/)).toBeVisible();
  await page.getByRole('link', { name: 'Services' }).first().click();
  await expect(page.getByText('998314')).toBeVisible();
});
