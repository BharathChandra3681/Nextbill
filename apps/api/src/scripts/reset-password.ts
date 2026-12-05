import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { eq } from 'drizzle-orm';
import { passwordSchema } from '@billing/shared';
import { db, pool } from '../db/client';
import { sessions, users } from '../db/schema';
import { hashPassword } from '../auth/password';
import { logActivity } from '../services/activity';

/** pnpm reset-password — run on the machine itself (there is no email reset). Also clears a lockout. */
async function main() {
  const [user] = await db.select().from(users).limit(1);
  if (!user) {
    console.error('No user exists yet. Open the app to run the first-run setup.');
    return 1;
  }
  let password = process.env.NEW_PASSWORD ?? '';
  if (!password) {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    password = await rl.question(`New password for ${user.email} (min 12 characters): `);
    const again = await rl.question('Repeat it: ');
    rl.close();
    if (password !== again) {
      console.error('The passwords do not match.');
      return 1;
    }
  }
  const ok = passwordSchema.safeParse(password);
  if (!ok.success) {
    console.error(ok.error.issues[0]?.message);
    return 1;
  }
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(password), failedLoginCount: 0, lockedUntil: null })
    .where(eq(users.id, user.id));
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  await logActivity(db, {
    entityType: 'user',
    entityId: user.id,
    action: 'password_reset',
    summary: 'Password reset from the command line',
  });
  console.log(`Password updated for ${user.email}. All sessions were signed out.`);
  return 0;
}

process.exitCode = await main();
await pool.end();
