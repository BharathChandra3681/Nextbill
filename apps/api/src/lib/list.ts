import type { FastifyReply } from 'fastify';
import { asc, desc, ilike, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { listQuery } from '@billing/shared';
import { parse } from './errors';

export type ListParams = ReturnType<typeof parseList>;

type ListBase = ReturnType<typeof listQuery.parse>;
/** Parsed list query: paging/sort plus any extra string filters (e.g. ?kind=foreign). */
export function parseList(query: unknown): ListBase & { csv: boolean } & Record<string, string | undefined> {
  const q = parse(listQuery.loose(), query) as ListBase & Record<string, unknown>;
  const extra: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(q)) if (typeof v === 'string') extra[k] = v;
  return { ...extra, ...q, csv: q.format === 'csv' } as ListBase & { csv: boolean } & Record<
      string,
      string | undefined
    >;
}

export function searchAny(term: string | undefined, cols: AnyColumn[]): SQL | undefined {
  const t = term?.trim();
  if (!t) return undefined;
  const pattern = `%${t.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  return or(...cols.map((c) => ilike(c, pattern)));
}

export function orderBy(
  sort: string | undefined,
  dir: 'asc' | 'desc' | undefined,
  allowed: Record<string, AnyColumn | SQL>,
  fallback: SQL[],
) {
  const col = sort ? allowed[sort] : undefined;
  if (!col) return fallback;
  return [dir === 'desc' ? desc(col) : asc(col)];
}

export const countAll = sql<number>`count(*) over()::int`;

// ── CSV ──
export type CsvColumn<T> = { label: string; value: (row: T) => string | number | boolean | null | undefined };

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  // Guard against spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const head = columns.map((c) => csvCell(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(c.value(r))).join(','));
  return '﻿' + [head, ...body].join('\r\n') + '\r\n';
}

export function sendCsv(reply: FastifyReply, filename: string, csv: string) {
  return reply
    .header('content-type', 'text/csv; charset=utf-8')
    .header('content-disposition', `attachment; filename="${filename}"`)
    .send(csv);
}

/** Minor units → "1234.50" for CSV/Excel. */
export function dec(minor: number | null | undefined, digits = 2): string {
  if (minor === null || minor === undefined) return '';
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const f = 10 ** digits;
  return `${neg ? '-' : ''}${Math.floor(abs / f)}${digits ? '.' + String(abs % f).padStart(digits, '0') : ''}`;
}
