import { expect, test } from '@playwright/test';
import * as mupdf from 'mupdf';
import { login } from './helpers';
import { apiClient, bankFor, lookupClient } from './api';

test('autosave survives closing the tab mid-edit', async ({ page, context }) => {
  await login(page);
  const api = apiClient(page.request);
  const clientId = await lookupClient(api, 'Acme Pune');
  const d = await api.post('/api/documents', {
    docType: 'invoice',
    clientId,
    issueDate: '2026-12-05',
    currency: 'INR',
    lines: [{ title: 'Work', quantity: '1', rateMinor: 100000, sacCode: '998313' }],
  });
  await page.goto(`/documents/${d.document.id}`);
  await page.getByRole('textbox', { name: 'PO number' }).fill('PO-CLOSE-1');
  // Close immediately — well inside the 1.5 s debounce, so only the pagehide keepalive save can catch it.
  await page.close({ runBeforeUnload: true });
  const p2 = await context.newPage();
  await expect
    .poll(
      async () => (await apiClient(p2.request).get(`/api/documents/${d.document.id}`)).document.poNumber,
      { timeout: 5000 },
    )
    .toBe('PO-CLOSE-1');
});

test('foreign invoice with foreign tax mode = IGST shows IGST in USD and in INR', async ({ page }) => {
  await login(page);
  const api = apiClient(page.request);
  await api.put('/api/settings/company/tax', {
    foreignTaxMode: 'igst',
    defaultGstRate: '18.00',
    roundOffEnabled: true,
  });
  try {
    const clientId = await lookupClient(api, 'Globex Inc');
    const d = await api.post('/api/documents', {
      docType: 'invoice',
      clientId,
      issueDate: '2026-12-05',
      currency: 'USD',
      exchangeRate: '84',
      bankAccountId: await bankFor(api, 'USD'),
      lines: [
        {
          lineKind: 'staff_aug',
          title: 'Technical Lead',
          quantity: '168',
          unit: 'hour',
          rateMinor: 4500,
          sacCode: '998313',
        },
      ],
    });
    const issued = await api.post(`/api/documents/${d.document.id}/issue`);
    expect(issued.document).toMatchObject({
      taxMode: 'export_igst',
      igstMinor: 136080,
      totalMinor: 892080,
      totalInrMinor: 74934720,
    });
    const text = mupdf.Document.openDocument(
      (await api.get(`/api/documents/${d.document.id}/pdf`)) as Buffer,
      'application/pdf',
    )
      .loadPage(0)
      .toStructuredText('preserve-whitespace')
      .asText();
    expect(text).toContain('$1,360.80'); // IGST in USD
    expect(text).toContain('IGST in INR');
    expect(text).toContain('₹1,14,307.20'); // IGST in INR
    expect(text).toContain('Export of Services');
  } finally {
    await api.put('/api/settings/company/tax', {
      foreignTaxMode: 'none',
      defaultGstRate: '18.00',
      roundOffEnabled: true,
    });
  }
});
