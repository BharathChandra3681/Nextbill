import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('invoice made with the keyboard only, autosaved, survives reload', async ({ page }) => {
  await login(page);
  const started = Date.now();
  await page.goto('/documents/new?type=invoice');
  const client = page.getByRole('combobox', { name: 'Client name' });
  await expect(client).toBeFocused();
  await page.keyboard.type('Acme');
  await page.keyboard.press('Enter');
  await expect(page.getByText('GSTIN: 27AAPFU0939F1ZV')).toBeVisible();

  // Tab → first line description
  await page.keyboard.press('Tab');
  const lines: Array<[string, string, string]> = [
    ['IT consulting', '42.5', '2500'],
    ['Hosting, cloud', '1', '15000'],
    ['Annual maintenance', '1', '20000'],
  ];
  for (const [desc, qty, rate] of lines) {
    await page.keyboard.type(desc);
    await page.keyboard.press('Enter'); // pick the service
    await page.keyboard.press('Tab');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(qty);
    await page.keyboard.press('Tab');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(rate);
    await page.keyboard.press('Enter'); // next row
  }
  // 1,06,250 + 15,000 + 20,000 = 1,41,250 + IGST 18% 25,425 = 1,66,675
  await expect(page.getByText('₹1,66,675.00').first()).toBeVisible();
  await expect(
    page.getByText('Rupees One Lakh Sixty Six Thousand Six Hundred Seventy Five Only'),
  ).toBeVisible();
  await expect(page.getByTestId('saved-indicator')).toBeVisible({ timeout: 10_000 });
  expect(Date.now() - started).toBeLessThan(60_000);
  // No bank account is chosen by default, so the invoice prints no bank details.
  await expect(page.getByText('Bank details (optional — not printed)')).toBeVisible();
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);
  await page.screenshot({ path: 'test-results/editor.png', fullPage: true });

  // Edit, then reload quickly — the change is saved (keepalive on pagehide / debounce)
  await page.getByRole('textbox', { name: 'PO number' }).fill('PO-4411');
  await page.waitForTimeout(1800);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'PO number' })).toHaveValue('PO-4411');
  await expect(page.getByText('₹1,66,675.00').first()).toBeVisible();
});

test('add a new client from inside the editor', async ({ page }) => {
  await login(page);
  await page.goto('/documents/new?type=quotation');
  await page.getByRole('combobox', { name: 'Client name' }).fill('Brand New Co');
  await page.getByRole('button', { name: /Add "Brand New Co" as new client/ }).click();
  await page.getByLabel('New client state').selectOption('29');
  await page.getByRole('button', { name: 'Add client' }).click();
  await expect(page.getByText('Karnataka (29)').first()).toBeVisible();
  await expect(page).toHaveURL(/\/documents\/new/);
  await expect(page.getByRole('heading', { name: 'QUOTATION' })).toBeVisible();
});
