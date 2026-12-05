import { expect, test } from '@playwright/test';
import * as mupdf from 'mupdf';
import { login } from './helpers';
import { apiClient, lookupClient } from './api';

test('reports render, export to Excel, and the client statement prints to PDF', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Reports' }).click();
  await page.getByRole('button', { name: 'This FY' }).click();
  await expect(page.getByRole('cell', { name: /INV\/\d{4}-\d{2}\/0001/ }).first()).toBeVisible();
  await page.getByRole('tab', { name: 'GSTR-1 export' }).click();
  await expect(page.getByText(/^b2b/)).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Excel' }).click();
  expect((await dl).suggestedFilename()).toMatch(/^GSTR1_.*\.xlsx$/);
  await page.getByRole('tab', { name: 'Revenue analysis' }).click();
  await expect(page.locator('.recharts-bar-rectangle').first()).toBeVisible();

  // Dashboard cards
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByText('Billed this month (INR equivalent)')).toBeVisible();
  await expect(page.getByText('Last 10 issued')).toBeVisible();

  // Statement PDF
  const api = apiClient(page.request);
  const clientId = await lookupClient(api, 'Acme Pune');
  const pdf = (await api.get(
    `/api/clients/${clientId}/statement?from=2026-04-01&to=2027-03-31&format=pdf`,
  )) as Buffer;
  const text = mupdf.Document.openDocument(pdf, 'application/pdf')
    .loadPage(0)
    .toStructuredText('preserve-whitespace')
    .asText();
  expect(text).toContain('STATEMENT OF ACCOUNT');
  expect(text).toContain('Acme Pune');
  expect(text).toContain('Closing balance');
  expect(text).toContain('Page 1 of 1');
});
