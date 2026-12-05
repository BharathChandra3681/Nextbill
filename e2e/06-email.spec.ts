import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { login } from './helpers';
import { apiClient } from './api';

const OUTBOX = path.resolve('.e2e-storage/outbox');

test('Email writes an .eml with the PDF attached and placeholders filled (file mode)', async ({ page }) => {
  await login(page);
  const api = apiClient(page.request);
  await api.put('/api/settings/email', {
    smtpHost: 'smtpout.secureserver.net',
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: 'billing@example.com',
    smtpPassword: '',
    fromName: 'Ziensys Billing',
    fromEmail: 'billing@example.com',
    replyTo: '',
    bccSelf: true,
  });
  fs.rmSync(OUTBOX, { recursive: true, force: true });

  await page.getByRole('link', { name: 'Bills', exact: true }).click();
  await page.getByRole('link', { name: /INV\/\d{4}-\d{2}\/0001/ }).click();
  await page.getByRole('button', { name: 'Email', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Email document' });
  await expect(dialog.getByLabel('Subject')).toHaveValue(/Invoice INV\/\d{4}-\d{2}\/0001 from Ziensys/);
  await expect(dialog.getByLabel('To')).toHaveValue('ap@acme.in');
  await expect(dialog.getByLabel('Bcc')).toHaveValue('billing@example.com');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/Saved to the outbox/)).toBeVisible();
  await expect(page.getByText('Emailed to ap@acme.in')).toBeVisible();

  const files = fs.readdirSync(OUTBOX);
  expect(files).toHaveLength(1);
  const eml = fs.readFileSync(path.join(OUTBOX, files[0]!), 'utf8');
  expect(eml).toMatch(/filename="?INV-\d{4}-\d{2}-0001\.pdf/);
  expect(eml).toContain('Content-Type: application/pdf');
  expect(eml).not.toMatch(/\{\{[a-z_]+\}\}/);
  expect(eml).toContain('From: Ziensys Billing <billing@example.com>');
});
