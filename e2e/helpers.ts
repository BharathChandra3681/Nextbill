import { expect, type Page } from '@playwright/test';

export const E2E_EMAIL = 'founder@example.com';
export const E2E_PASSWORD = 'a very long password 1';

export async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(E2E_EMAIL);
  await page.getByLabel('Password').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}
