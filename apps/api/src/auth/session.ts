import { eq, lt, or } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { db } from '../db/client';
import { sessions, users, companySettings } from '../db/schema';
import { env } from '../env';
import { randomToken, sha256Hex } from '../lib/crypto';

export const SESSION_COOKIE = 'sid';
export const ABSOLUTE_LIFETIME_MS = 7 * 24 * 3600 * 1000;

export async function idleHours(): Promise<number> {
  const [row] = await db.select({ h: companySettings.sessionIdleHours }).from(companySettings).limit(1);
  return row?.h ?? 12;
}

export async function createSession(req: FastifyRequest, reply: FastifyReply, userId: string) {
  const token = randomToken(32);
  await db.insert(sessions).values({
    userId,
    tokenHash: sha256Hex(token),
    expiresAt: new Date(Date.now() + ABSOLUTE_LIFETIME_MS),
    ip: req.ip,
    userAgent: req.headers['user-agent']?.slice(0, 300) ?? null,
  });
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure: env.isProd,
    signed: true,
    maxAge: ABSOLUTE_LIFETIME_MS / 1000,
  });
}

export type SessionUser = { id: string; email: string; totpEnabled: boolean; sessionId: string };

export async function readSession(req: FastifyRequest): Promise<SessionUser | null> {
  const raw = req.cookies[SESSION_COOKIE];
  if (!raw) return null;
  const unsigned = req.unsignCookie(raw);
  if (!unsigned.valid || !unsigned.value) return null;
  const [row] = await db
    .select({ s: sessions, u: { id: users.id, email: users.email, totpEnabled: users.totpEnabled } })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, sha256Hex(unsigned.value)))
    .limit(1);
  if (!row) return null;
  const now = Date.now();
  const idleMs = (await idleHours()) * 3600 * 1000;
  if (row.s.expiresAt.getTime() < now || row.s.lastSeenAt.getTime() + idleMs < now) {
    await db.delete(sessions).where(eq(sessions.id, row.s.id));
    return null;
  }
  if (now - row.s.lastSeenAt.getTime() > 60_000) {
    await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.s.id));
  }
  return { ...row.u, sessionId: row.s.id };
}

export async function destroySession(req: FastifyRequest, reply: FastifyReply) {
  const user = req.user;
  if (user) await db.delete(sessions).where(eq(sessions.id, user.sessionId));
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

export async function purgeExpiredSessions() {
  await db.delete(sessions).where(or(lt(sessions.expiresAt, new Date())));
}
