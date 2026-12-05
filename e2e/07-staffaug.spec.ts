import { expect, test } from '@playwright/test';
import * as mupdf from 'mupdf';
import { login } from './helpers';
import { apiClient, bankFor, lookupClient } from './api';

test('timesheet pasted from Excel prints as Annexure A; recurring draft shows on the dashboard', async ({
  page,
}) => {
  await login(page);
  const api = apiClient(page.request);
  const clientId = await lookupClient(api, 'Globex Inc');
  const d = await api.post('/api/documents', {
    docType: 'invoice',
    clientId,
    issueDate: '2026-12-01',
    currency: 'USD',
    exchangeRate: '84',
    bankAccountId: await bankFor(api, 'USD'),
    lines: [
      {
        lineKind: 'staff_aug',
        title: 'Technical Lead',
        resourceName: 'Rahul S.',
        quantity: '1',
        unit: 'hour',
        rateMinor: 4500,
        sacCode: '998313',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
      },
    ],
  });
  await page.goto(`/documents/${d.document.id}`);
  await page.getByRole('button', { name: '+ Timesheet' }).click();
  const rows = Array.from(
    { length: 21 },
    (_, i) => `${String(i + 2).padStart(2, '0')}/11/2026\t8\tSprint work`,
  ).join('\n');
  await page.getByLabel('Paste timesheet rows').fill(rows);
  await page.getByRole('button', { name: 'Add pasted rows' }).click();
  await expect(page.getByText('21 days ·')).toBeVisible();
  await page.getByRole('button', { name: 'Save and set quantity to 168' }).click();
  await expect(page.getByRole('button', { name: 'Timesheet: 21 days · 168 h' })).toBeVisible();
  await expect(page.getByText('$7,560.00').first()).toBeVisible();
  await expect(page.getByText('Annexure A — Timesheet')).toBeVisible();
  await expect(page.getByTestId('saved-indicator')).toBeVisible({ timeout: 10_000 });

  const issued = await api.post(`/api/documents/${d.document.id}/issue`);
  const pdf = (await api.get(`/api/documents/${d.document.id}/pdf`)) as Buffer;
  const doc = mupdf.Document.openDocument(pdf, 'application/pdf');
  expect(doc.countPages()).toBe(2);
  const p2 = doc.loadPage(1).toStructuredText('preserve-whitespace').asText();
  expect(p2).toContain('Annexure A — Timesheet');
  expect(p2).toContain('Page 2 of 2');
  expect(p2).toContain('168');
  expect(p2).toContain(issued.document.number);

  // Recurring: a review-only draft with last month's period
  await api.post(`/api/documents/${d.document.id}/recurring`, { dayOfMonth: 1 });
  const run = await api.post('/api/recurring/run', { today: '2027-01-01' });
  expect(run.created).toHaveLength(1);
  const draft = await api.get(`/api/documents/${run.created[0]}`);
  expect(draft.document).toMatchObject({
    status: 'draft',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
  });
  await page.goto('/');
  await page.getByRole('link', { name: '1 recurring draft waiting for review' }).click();
  await expect(page.getByRole('link', { name: 'Draft invoice' })).toBeVisible();
});
