import { hmac, randomToken, timingSafeEqualStr } from '../lib/crypto';

/** Signed, 60-second, single-use tokens that let the PDF engine open the print route without a login. */
const TTL_MS = 60_000;
const used = new Map<string, number>();

export type PrintKind = 'documents' | 'receipts' | 'statements';

export function createPrintToken(kind: PrintKind, id: string, extra = ''): string {
  const payload = `${kind}.${id}.${Date.now() + TTL_MS}.${randomToken(12)}.${Buffer.from(extra).toString('base64url')}`;
  return `${Buffer.from(payload).toString('base64url')}.${hmac(payload)}`;
}

export function consumePrintToken(token: string, kind: PrintKind, id: string): { extra: string } | null {
  const [p, sig] = token.split('.');
  if (!p || !sig) return null;
  const payload = Buffer.from(p, 'base64url').toString();
  if (!timingSafeEqualStr(hmac(payload), sig)) return null;
  const [k, docId, exp, nonce, extra] = payload.split('.');
  if (k !== kind || docId !== id || !exp || !nonce) return null;
  if (Number(exp) < Date.now()) return null;
  const now = Date.now();
  for (const [n, e] of used) if (e < now) used.delete(n);
  if (used.has(nonce)) return null;
  used.set(nonce, Number(exp));
  return { extra: Buffer.from(extra ?? '', 'base64url').toString() };
}
