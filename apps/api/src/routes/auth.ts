import type { FastifyInstance } from 'fastify';
import { eq, sql } from 'drizzle-orm';
import { loginSchema, changePasswordSchema, totpConfirmSchema, totpDisableSchema } from '@billing/shared';
import { db } from '../db/client';
import { users, sessions } from '../db/schema';
import { env } from '../env';
import { HttpError, parse } from '../lib/errors';
import { decryptSecret, encryptSecret } from '../lib/crypto';
import { hashPassword, verifyPassword } from '../auth/password';
import { createSession, destroySession } from '../auth/session';
import { consumeRecoveryCode, newRecoveryCodes, newTotpSecret, totpQr, verifyTotp } from '../auth/totp';
import { logActivity } from '../services/activity';
import { getCompany } from '../services/settings';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

export async function authRoutes(app: FastifyInstance) {
  app.get('/api/auth/me', async (req) => {
    const [{ count }] = (await db.select({ count: sql<number>`count(*)::int` }).from(users)) as [
      { count: number },
    ];
    const company = req.user ? await getCompany() : null;
    return {
      user: req.user ? { email: req.user.email, totpEnabled: req.user.totpEnabled } : null,
      needsUser: count === 0,
      setupComplete: Boolean(company?.setupCompletedAt),
      emailMode: env.EMAIL_MODE,
    };
  });

  app.post(
    '/api/auth/login',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const input = parse(loginSchema, req.body);
      // Single-user app: failures count against the one account whatever email was typed.
      const [user] = await db.select().from(users).limit(1);
      if (!user) throw new HttpError(401, 'Email or password is incorrect');

      if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
        throw new HttpError(
          423,
          `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
        );
      }

      const fail = async (message: string) => {
        const failed = user.failedLoginCount + 1;
        const locked = failed >= MAX_FAILED_LOGINS;
        await db
          .update(users)
          .set({
            failedLoginCount: locked ? 0 : failed,
            lockedUntil: locked ? new Date(Date.now() + LOCK_MINUTES * 60000) : user.lockedUntil,
          })
          .where(eq(users.id, user.id));
        await logActivity(db, {
          entityType: 'user',
          entityId: user.id,
          action: 'login_failed',
          summary: `Failed login for ${input.email} from ${req.ip}${locked ? ' — account locked for 15 minutes' : ''}`,
        });
        if (locked)
          throw new HttpError(423, `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
        throw new HttpError(401, message);
      };

      const passwordOk =
        input.email === user.email && (await verifyPassword(user.passwordHash, input.password));
      if (!passwordOk) return fail('Email or password is incorrect');

      let recoveryLeft: string[] | null = null;
      if (user.totpEnabled && user.totpSecretEnc) {
        if (!input.code) return { totpRequired: true };
        const secret = decryptSecret(user.totpSecretEnc);
        if (/^\d{6}$/.test(input.code)) {
          if (!verifyTotp(secret, input.code)) return fail('That code is not valid');
        } else {
          recoveryLeft = await consumeRecoveryCode(user.recoveryCodes, input.code);
          if (!recoveryLeft) return fail('That recovery code is not valid');
        }
      }

      await db
        .update(users)
        .set({
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
          ...(recoveryLeft ? { recoveryCodes: recoveryLeft } : {}),
        })
        .where(eq(users.id, user.id));
      await createSession(req, reply, user.id);
      await logActivity(db, {
        entityType: 'user',
        entityId: user.id,
        action: 'login',
        summary: `Logged in from ${req.ip}${recoveryLeft ? ' using a recovery code' : ''}`,
      });
      return { ok: true };
    },
  );

  app.post('/api/auth/logout', async (req, reply) => {
    await destroySession(req, reply);
    return { ok: true };
  });

  app.post('/api/auth/password', async (req) => {
    const input = parse(changePasswordSchema, req.body);
    const [user] = await db.select().from(users).where(eq(users.id, req.user!.id));
    if (!user || !(await verifyPassword(user.passwordHash, input.current)))
      throw new HttpError(400, 'Current password is incorrect', { current: 'Current password is incorrect' });
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(input.password) })
      .where(eq(users.id, user.id));
    await db
      .delete(sessions)
      .where(sql`${sessions.userId} = ${user.id} and ${sessions.id} <> ${req.user!.sessionId}`);
    await logActivity(db, {
      entityType: 'user',
      entityId: user.id,
      action: 'password_changed',
      summary: 'Password changed',
    });
    return { ok: true };
  });

  // ── Two-factor (TOTP) ──
  app.post('/api/auth/totp/setup', async (req) => {
    const secret = newTotpSecret();
    await db
      .update(users)
      .set({ totpSecretEnc: encryptSecret(secret), totpEnabled: false })
      .where(eq(users.id, req.user!.id));
    const company = await getCompany();
    const qr = await totpQr(secret, req.user!.email, company?.tradeName || company?.legalName || 'Billing');
    return { secret, ...qr };
  });

  app.post('/api/auth/totp/enable', async (req) => {
    const { code } = parse(totpConfirmSchema, req.body);
    const [user] = await db.select().from(users).where(eq(users.id, req.user!.id));
    if (!user?.totpSecretEnc) throw new HttpError(400, 'Start 2FA setup first');
    if (!verifyTotp(decryptSecret(user.totpSecretEnc), code))
      throw new HttpError(400, 'That code is not valid', { code: 'That code is not valid' });
    const { codes, hashes } = await newRecoveryCodes();
    await db.update(users).set({ totpEnabled: true, recoveryCodes: hashes }).where(eq(users.id, user.id));
    await logActivity(db, {
      entityType: 'user',
      entityId: user.id,
      action: 'totp_enabled',
      summary: 'Two-factor login turned on',
    });
    return { recoveryCodes: codes };
  });

  app.post('/api/auth/totp/disable', async (req) => {
    const { password } = parse(totpDisableSchema, req.body);
    const [user] = await db.select().from(users).where(eq(users.id, req.user!.id));
    if (!user || !(await verifyPassword(user.passwordHash, password)))
      throw new HttpError(400, 'Password is incorrect', { password: 'Password is incorrect' });
    await db
      .update(users)
      .set({ totpEnabled: false, totpSecretEnc: null, recoveryCodes: [] })
      .where(eq(users.id, user.id));
    await logActivity(db, {
      entityType: 'user',
      entityId: user.id,
      action: 'totp_disabled',
      summary: 'Two-factor login turned off',
    });
    return { ok: true };
  });
}
