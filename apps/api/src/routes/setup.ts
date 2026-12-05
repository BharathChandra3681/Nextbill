import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { setupUserSchema } from '@billing/shared';
import { db } from '../db/client';
import { users } from '../db/schema';
import { HttpError, parse } from '../lib/errors';
import { hashPassword } from '../auth/password';
import { createSession } from '../auth/session';
import { logActivity } from '../services/activity';

async function userCount() {
  const [r] = (await db.select({ c: sql<number>`count(*)::int` }).from(users)) as [{ c: number }];
  return r.c;
}

/** /api/setup/* works only while no user exists (first-run wizard, step 1). */
export async function setupRoutes(app: FastifyInstance) {
  app.get('/api/setup/status', async () => ({ needsUser: (await userCount()) === 0 }));

  app.post('/api/setup/user', async (req, reply) => {
    const input = parse(setupUserSchema, req.body);
    const user = await db.transaction(async (tx) => {
      await tx.execute(sql`lock table users in exclusive mode`);
      const [r] = (await tx.select({ c: sql<number>`count(*)::int` }).from(users)) as [{ c: number }];
      if (r.c > 0) throw new HttpError(403, 'Setup has already been completed');
      const [u] = await tx
        .insert(users)
        .values({ email: input.email, passwordHash: await hashPassword(input.password) })
        .returning();
      await logActivity(tx, {
        entityType: 'user',
        entityId: u!.id,
        action: 'create',
        summary: `Login created for ${input.email}`,
      });
      return u!;
    });
    await createSession(req, reply, user.id);
    return { ok: true };
  });
}
