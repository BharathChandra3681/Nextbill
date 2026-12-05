import type { FastifyInstance } from 'fastify';
import { and, desc, gte, ilike, lte, or, sql, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { activityLog } from '../db/schema';
import { env } from '../env';
import { countAll, parseList, sendCsv, toCsv } from '../lib/list';
import { listBackups, runLoggedBackup } from '../services/backup';
import { getCompany } from '../services/settings';

export async function adminRoutes(app: FastifyInstance) {
  // ── Backups ──
  app.get('/api/backup', async () => {
    const c = await getCompany();
    return {
      lastBackupAt: c?.lastBackupAt ?? null,
      lastBackupFile: c?.lastBackupFile ?? null,
      folder: env.BACKUP_DIR,
      backups: await listBackups(),
      passphraseSet: env.BACKUP_PASSPHRASE.length >= 12,
    };
  });
  app.post('/api/backup/run', async () => {
    const r = await runLoggedBackup('manual');
    return { file: r.file, bytes: r.bytes };
  });

  // ── Activity log (read-only) ──
  app.get('/api/activity', async (req, reply) => {
    const p = parseList(req.query);
    const t = p.q?.trim();
    const where = and(
      t
        ? or(
            ilike(activityLog.summary, `%${t.replace(/[%_\\]/g, (m) => `\\${m}`)}%`),
            ilike(activityLog.action, `%${t}%`),
          )
        : undefined,
      p.entityType ? eq(activityLog.entityType, p.entityType) : undefined,
      p.action ? eq(activityLog.action, p.action) : undefined,
      p.from ? gte(activityLog.at, new Date(`${p.from}T00:00:00`)) : undefined,
      p.to ? lte(activityLog.at, new Date(`${p.to}T23:59:59.999`)) : undefined,
    );
    const q = db
      .select({ a: activityLog, total: countAll })
      .from(activityLog)
      .where(where)
      .orderBy(desc(activityLog.at));
    const rows = p.csv ? await q : await q.limit(p.pageSize).offset((p.page - 1) * p.pageSize);
    const items = rows.map((r) => r.a);
    if (p.csv)
      return sendCsv(
        reply,
        'activity.csv',
        toCsv(items, [
          { label: 'When', value: (a) => a.at.toISOString() },
          { label: 'Entity', value: (a) => a.entityType },
          { label: 'Action', value: (a) => a.action },
          { label: 'Summary', value: (a) => a.summary },
          { label: 'Details', value: (a) => (a.diff ? JSON.stringify(a.diff) : '') },
        ]),
      );
    const facets = await db.execute<{ entity_type: string; action: string }>(
      sql`select distinct entity_type, action from activity_log order by 1, 2`,
    );
    return { items, total: rows[0]?.total ?? 0, page: p.page, pageSize: p.pageSize, facets: facets.rows };
  });
}
