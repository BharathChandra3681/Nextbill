import { activityLog } from '../db/schema';
import type { DbOrTx } from '../db/client';

export type ActivityEntry = {
  entityType: string;
  entityId?: string | null;
  action: string;
  summary: string;
  diff?: unknown;
};

/** Appends to the activity log (append-only; a trigger blocks UPDATE/DELETE). */
export async function logActivity(dbx: DbOrTx, e: ActivityEntry) {
  await dbx.insert(activityLog).values({
    entityType: e.entityType,
    entityId: e.entityId ?? null,
    action: e.action,
    summary: e.summary,
    diff: e.diff === undefined ? null : (e.diff as object),
  });
}

/** Before/after diff of the keys that changed. */
export function diffObjects(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown>,
) {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  const secret = /password|secret|hash|token/i;
  for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) {
    if (key === 'updatedAt' || key === 'createdAt') continue;
    const a = before?.[key];
    const b = after[key];
    if (JSON.stringify(a) !== JSON.stringify(b))
      out[key] = secret.test(key) ? { from: '•••', to: '•••' } : { from: a, to: b };
  }
  return out;
}
