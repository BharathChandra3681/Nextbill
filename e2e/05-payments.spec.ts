import { expect, test } from '@playwright/test';
import * as mupdf from 'mupdf';
import { login } from './helpers';
import { apiClient, bankFor, lookupClient } from './api';

test('record a payment with TDS from the invoice, then download the receipt', async ({ page }) => {
  await login(page);
  const api = apiClient(page.request);
  const clientId = await lookupClient(api, 'Acme Pune');
  const d = await api.post('/api/documents', {
    docType: 'invoice',
    clientId,
    issueDate: '2026-12-05',
    dueDate: '2026-12-20',
    currency: 'INR',
    bankAccountId: await bankFor(api, 'INR'),
    lines: [
      {
        title: 'Consulting',
        quantity: '1',
        rateMinor: 10000000,
        unit: 'fixed',
        sacCode: '998313',
        gstRate: '18.00',
      },
    ],
  });
  const issued = await api.post(`/api/documents/${d.document.id}/issue`);
  expect(issued.document.totalMinor).toBe(11800000);

  await page.goto(`/documents/${d.document.id}`);
  await page.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('heading', { name: 'Record payment' })).toBeVisible();
  const allocate = page.getByLabel(`Allocate to ${issued.document.number}`);
  await expect(allocate).toHaveValue('118000.00');
  await page.getByLabel('Amount received').fill('108000');
  await allocate.fill('108000');
  await page.getByLabel(`TDS on ${issued.document.number}`).fill('10000');
  await page.getByLabel('Reference (UTR, cheque no.)').fill('UTR123');
  await page.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('heading', { name: /RC\/\d{4}-\d{2}\/0001/ })).toBeVisible();

  await page.goto(`/documents/${d.document.id}`);
  await expect(page.locator('.paper-ribbon')).toHaveText('PAID');

  const payments = (await api.get('/api/payments')) as { items: Array<{ id: string }> };
  const pdf = (await api.get(`/api/payments/${payments.items[0]!.id}/pdf`)) as Buffer;
  const text = mupdf.Document.openDocument(pdf, 'application/pdf')
    .loadPage(0)
    .toStructuredText('preserve-whitespace')
    .asText();
  expect(text).toContain('PAYMENT RECEIPT');
  expect(text).toContain('RC/2026-27/0001');
  expect(text).toContain('TDS deducted by client');
  expect(text).toContain('Amount applied'); // receipt table header, not the invoice one
  expect(text).not.toContain('Qty/Hrs');
  expect(text).toContain('₹1,08,000.00');
  expect(text).toContain('Rupees One Lakh Eight Thousand Only');
});
