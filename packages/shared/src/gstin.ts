const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Computes the GSTIN check character for the first 14 characters. */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = CHARS.indexOf(first14[i] ?? '');
    if (value < 0) return '?';
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36] ?? '?';
}

export type GstinCheck = { valid: true; stateCode: string; pan: string } | { valid: false; reason: string };

/** Validates a GSTIN: 15 characters, structure, and checksum. */
export function validateGstin(raw: string): GstinCheck {
  const g = raw.trim().toUpperCase();
  if (g.length !== 15) return { valid: false, reason: 'GSTIN must be 15 characters' };
  if (!GSTIN_RE.test(g)) return { valid: false, reason: 'GSTIN format is not valid' };
  if (gstinCheckChar(g.slice(0, 14)) !== g[14])
    return { valid: false, reason: 'GSTIN checksum does not match' };
  return { valid: true, stateCode: g.slice(0, 2), pan: g.slice(2, 12) };
}

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
