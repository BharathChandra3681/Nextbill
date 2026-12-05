/**
 * The one company this app bills for. Loaded on first start so the setup wizard only asks for a login.
 * Edit later in Settings → Company (e.g. to add the GSTIN or replace the placeholder PAN).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NUMBER_FORMAT_DEFAULTS } from '@billing/shared';

export const COMPANY_PROFILE = {
  legalName: 'Ziensys IT Solution Private Limited',
  tradeName: null as string | null,
  cin: 'U62013TS2026PTC218595',
  gstin: null as string | null, // TODO: add the GSTIN from the GST registration certificate
  pan: 'AAACZ0000Z', // PLACEHOLDER — replace with the real company PAN before issuing real invoices
  addressLine1: 'WeWork Rajapushpa Summit, 130P & 115/1P, Nanakramguda',
  addressLine2: 'Gachibowli, Serilingampally, K.V. Rangareddy',
  city: 'Hyderabad',
  stateCode: '36',
  stateName: 'Telangana',
  pincode: '500032',
  email: null as string | null,
  phone: null as string | null,
  website: null as string | null,
  numberFormats: { ...NUMBER_FORMAT_DEFAULTS },
};

export const COMPANY_LOGO = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../assets/company-logo.png',
);

/** Copies the bundled logo into storage (re-encoded like any upload). Returns the storage path or null. */
export async function installCompanyLogo(storageDir: string): Promise<string | null> {
  const buf = await fs.readFile(COMPANY_LOGO).catch(() => null);
  if (!buf) return null;
  const { reencodeImage } = await import('./routes/files');
  await fs.mkdir(storageDir, { recursive: true });
  await fs.writeFile(path.join(storageDir, 'logo.png'), await reencodeImage(buf));
  return 'logo.png';
}
