import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { emailLog } from '../../db/schema';

export async function attemptsOf(logId: string) {
  const [r] = await db.select({ attempts: emailLog.attempts }).from(emailLog).where(eq(emailLog.id, logId));
  return { attempts: r?.attempts ?? 1 };
}
