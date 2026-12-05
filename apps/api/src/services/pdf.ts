import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser } from 'playwright';
import { env } from '../env';
import { createPrintToken, type PrintKind } from './print-token';

let browserPromise: Promise<Browser> | null = null;

function browser(): Promise<Browser> {
  browserPromise ??= chromium.launch({ args: ['--font-render-hinting=none'] }).catch((err) => {
    browserPromise = null;
    throw err;
  });
  return browserPromise;
}

export async function closeBrowser() {
  if (!browserPromise) return;
  const b = await browserPromise.catch(() => null);
  browserPromise = null;
  await b?.close();
}

/**
 * Renders the app's own print route to an A4 PDF. The print route is the same InvoicePaper component
 * the editor uses, so the PDF matches the screen.
 */
export async function renderPdf(kind: PrintKind, id: string, extra = ''): Promise<Buffer> {
  const b = await browser();
  const context = await b.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    const token = createPrintToken(kind, id, extra);
    const url = `${env.APP_BASE_URL.replace(/\/$/, '')}/print/${kind}/${id}?token=${encodeURIComponent(token)}`;
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForFunction(
      () => (globalThis as unknown as { __PAPER_READY__?: boolean | string }).__PAPER_READY__ !== undefined,
      null,
      {
        timeout: 30_000,
      },
    );
    const state = await page.evaluate(
      () => (globalThis as unknown as { __PAPER_READY__?: boolean | string }).__PAPER_READY__,
    );
    if (state !== true) throw new Error(`Print page failed: ${String(state)}`);
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });
    return Buffer.from(pdf);
  } finally {
    await context.close();
  }
}

export function sha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Writes a PDF under STORAGE_DIR and returns its relative path. */
export async function storePdf(relPath: string, buf: Buffer): Promise<string> {
  const abs = path.join(env.STORAGE_DIR, relPath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buf);
  return relPath;
}

export async function readStored(relPath: string): Promise<Buffer | null> {
  return fs.readFile(path.join(env.STORAGE_DIR, relPath)).catch(() => null);
}
