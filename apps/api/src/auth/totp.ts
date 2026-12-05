import crypto from 'node:crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';
import QRCode from 'qrcode';
import { hashPassword, verifyPassword } from './password';

export function newTotpSecret(): string {
  return generateSecret();
}

export async function totpQr(secret: string, email: string, issuer: string) {
  const uri = generateURI({ issuer, label: email, secret });
  return { uri, qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
}

export function verifyTotp(secret: string, code: string): boolean {
  try {
    return verifySync({ secret, token: code, epochTolerance: 30 }).valid;
  } catch {
    return false;
  }
}

/** 10 one-time recovery codes like "k3f9-x2pq" and their argon2 hashes. */
export async function newRecoveryCodes(): Promise<{ codes: string[]; hashes: string[] }> {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const codes = Array.from({ length: 10 }, () => {
    const bytes = crypto.randomBytes(8);
    const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
  });
  return { codes, hashes: await Promise.all(codes.map(hashPassword)) };
}

/** Returns the remaining hashes when the code matched one, else null. */
export async function consumeRecoveryCode(hashes: string[], code: string): Promise<string[] | null> {
  const normalized = code.trim().toLowerCase();
  for (let i = 0; i < hashes.length; i++) {
    if (await verifyPassword(hashes[i]!, normalized)) return hashes.filter((_, j) => j !== i);
  }
  return null;
}
