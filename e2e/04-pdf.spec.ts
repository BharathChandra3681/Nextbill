import { expect, test } from '@playwright/test';
import * as mupdf from 'mupdf';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { login } from './helpers';
import { apiClient, bankFor, lookupClient } from './api';

const line = (i: number) => ({
  title: `Development sprint ${i}`,
  quantity: '8',
  rateMinor: 250000,
  unit: 'hour',
  sacCode: '998314',
  gstRate: '18.00',
});

function pdfPages(buf: Buffer) {
  const doc = mupdf.Document.openDocument(buf, 'application/pdf');
  const pages = [];
  for (let i = 0; i < doc.countPages(); i++) {
    const page = doc.loadPage(i);
    pages.push({ text: page.toStructuredText('preserve-whitespace').asText(), page });
  }
  return pages;
}

test('PDF matches the on-screen sheet, flows to page 2, renders ₹ € $', async ({ page, browser }) => {
  await login(page);
  const api = apiClient(page.request);
  const clientId = await lookupClient(api, 'Acme Pune');
  const bankAccountId = await bankFor(api, 'INR');

  // A one-page INR invoice for the visual comparison
  const short = await api.post('/api/documents', {
    docType: 'invoice',
    clientId,
    issueDate: '2026-12-05',
    dueDate: '2026-12-20',
    currency: 'INR',
    bankAccountId,
    notes: 'Thank you for your business.',
    lines: [
      line(1),
      line(2),
      {
        title: 'Hosting — December 2026',
        quantity: '1',
        rateMinor: 1500000,
        unit: 'month',
        sacCode: '998315',
        gstRate: '18.00',
      },
    ],
  });
  const id = short.document.id;
  const issued = await api.post(`/api/documents/${id}/issue`);
  expect(issued.document.pdfSha256).toMatch(/^[0-9a-f]{64}$/);
  const pdf = (await api.get(`/api/documents/${id}/pdf`)) as Buffer;
  const pages = pdfPages(pdf);
  expect(pages).toHaveLength(1);
  expect(pages[0]!.text).toContain('TAX INVOICE');
  expect(pages[0]!.text).toContain(issued.document.number);
  expect(pages[0]!.text).toContain('₹');
  expect(pages[0]!.text).toContain('Page 1 of 1');
  expect(pages[0]!.text).toContain('CIN: U62013TS2026PTC218595');

  // Screenshot of the print route at A4 size (96 dpi) vs the PDF rasterised at 96 dpi
  const { token } = await api.post(`/api/documents/${id}/print-token`);
  const ctx = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1 });
  const p2 = await ctx.newPage();
  await p2.goto(`/print/documents/${id}?token=${encodeURIComponent(token)}`);
  await p2.waitForFunction(() => (window as { __PAPER_READY__?: unknown }).__PAPER_READY__ === true);
  await p2.emulateMedia({ media: 'print' });
  const shot = PNG.sync.read(await p2.screenshot({ clip: { x: 0, y: 0, width: 794, height: 1123 } }));
  await ctx.close();

  const scale = 96 / 72;
  const pix = pages[0]!.page.toPixmap(
    mupdf.Matrix.scale(scale, scale),
    mupdf.ColorSpace.DeviceRGB,
    false,
    true,
  );
  const raster = PNG.sync.read(Buffer.from(pix.asPNG()));
  const w = Math.min(shot.width, raster.width);
  const h = Math.min(shot.height, raster.height);
  const crop = (img: PNG) => {
    const out = new PNG({ width: w, height: h });
    PNG.bitblt(img, out, 0, 0, w, h, 0, 0);
    return out;
  };
  const a = crop(shot);
  const b = crop(raster);
  const diff = new PNG({ width: w, height: h });
  const changed = pixelmatch(a.data, b.data, diff.data, w, h, { threshold: 0.35, includeAA: false });
  const ratio = changed / (w * h);
  test.info().attachments.push({ name: 'diff.png', contentType: 'image/png', body: PNG.sync.write(diff) });
  console.log(`screen vs PDF: ${changed} pixels differ (${(ratio * 100).toFixed(3)}%)`);
  expect(Math.abs(raster.height - 1123)).toBeLessThanOrEqual(1);
  expect(ratio).toBeLessThan(0.01);

  // 40 lines flow to page 2 with the header repeated and "Page 2 of 2"
  const long = await api.post('/api/documents', {
    docType: 'invoice',
    clientId,
    issueDate: '2026-12-05',
    currency: 'INR',
    bankAccountId,
    lines: Array.from({ length: 40 }, (_, i) => line(i + 1)),
  });
  await api.post(`/api/documents/${long.document.id}/issue`);
  const longPages = pdfPages((await api.get(`/api/documents/${long.document.id}/pdf`)) as Buffer);
  expect(longPages).toHaveLength(2);
  expect(longPages[1]!.text).toContain('Page 2 of 2');
  expect(longPages[1]!.text).toContain('Description'); // table header repeated
  expect(longPages[1]!.text).toContain('Qty/Hrs');

  // USD and EUR symbols
  for (const [currency, symbol] of [
    ['USD', '$'],
    ['EUR', '€'],
  ] as const) {
    const foreign = (
      await api.post('/api/clients', {
        displayName: `Foreign ${currency}`,
        kind: 'foreign',
        countryCode: 'NL',
        defaultCurrency: currency,
      })
    ).id;
    const d = await api.post('/api/documents', {
      docType: 'invoice',
      clientId: foreign,
      issueDate: '2026-12-05',
      currency,
      exchangeRate: currency === 'USD' ? '84' : '90.5',
      bankAccountId: await bankFor(api, currency),
      lines: [
        {
          title: 'Technical Lead',
          quantity: '168',
          rateMinor: 4500,
          unit: 'hour',
          sacCode: '998313',
          gstRate: '18.00',
          lineKind: 'staff_aug',
        },
      ],
    });
    await api.post(`/api/documents/${d.document.id}/issue`);
    const t = pdfPages((await api.get(`/api/documents/${d.document.id}/pdf`)) as Buffer)[0]!.text;
    expect(t).toContain(`${symbol}7,560.00`);
    expect(t).toContain('Export of Services');
    expect(t).toContain('Equivalent in INR');
  }
});

test('issued invoice is read-only in the UI with Download PDF and a ribbon', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Bills', exact: true }).click();
  await page.getByRole('link', { name: /INV\/\d{4}-\d{2}\/0001/ }).click();
  await expect(page.locator('.paper-ribbon')).toHaveText('UNPAID');
  await expect(page.getByRole('combobox', { name: 'Client name' })).toHaveCount(0);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  expect((await dl).suggestedFilename()).toMatch(/^INV-\d{4}-\d{2}-0001\.pdf$/);
});
