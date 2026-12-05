import { formatQty, hundredths, timesheetTotal } from '@billing/shared';
import { fmtDate } from '@/lib/utils';
import { Footer } from './blocks';
import { formatPeriod } from './format';
import type { PaperDoc, PaperLine } from './types';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ROWS_PER_PAGE = 38;

type Item =
  | { kind: 'head'; line: PaperLine; index: number }
  | { kind: 'row'; workDate: string; hours: string; note: string | null }
  | { kind: 'total'; line: PaperLine };

/** Splits every line's timesheet into fixed-size annexure pages (a heading counts as 2 rows, a total as 2). */
export function annexurePages(lines: PaperLine[]): Item[][] {
  const items: Item[] = [];
  lines.forEach((line, index) => {
    if (!line.timesheet.length) return;
    items.push({ kind: 'head', line, index });
    for (const t of line.timesheet) items.push({ kind: 'row', ...t });
    items.push({ kind: 'total', line });
  });
  if (!items.length) return [];
  const pages: Item[][] = [[]];
  let used = 0;
  for (const it of items) {
    const cost = it.kind === 'row' ? 1 : 2;
    if (used + cost > ROWS_PER_PAGE) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1]!.push(it);
    used += cost;
  }
  return pages;
}

export function AnnexurePages({
  doc,
  clientName,
  pages,
  first,
  total,
}: {
  doc: PaperDoc;
  clientName: string;
  pages: Item[][];
  first: number;
  total: number;
}) {
  return (
    <>
      {pages.map((items, pi) => (
        <div className="paper-sheet" key={`annex-${pi}`}>
          <div className="paper-content">
            <div
              style={{ borderBottom: '0.6mm solid var(--accent)', paddingBottom: '2mm', marginBottom: '3mm' }}
            >
              <div className="paper-annex-title">Annexure A — Timesheet{pi > 0 ? ' (continued)' : ''}</div>
              <div className="paper-line-sub">
                {doc.number ?? 'Draft'} · {clientName}
              </div>
            </div>
            {items.map((it, i) => {
              if (it.kind === 'head')
                return (
                  <div
                    key={i}
                    className="paper-row paper-thead"
                    style={{ gridTemplateColumns: '28mm 14mm 18mm 1fr', marginTop: i > 0 ? '3mm' : 0 }}
                  >
                    <div style={{ gridColumn: '1 / -1' }}>
                      Line {it.index + 1}: {it.line.title}
                      {it.line.resourceName ? ` (${it.line.resourceName})` : ''}
                      {it.line.periodStart
                        ? ` · ${formatPeriod(it.line.periodStart, it.line.periodEnd)}`
                        : ''}
                    </div>
                  </div>
                );
              if (it.kind === 'row') {
                const day = DAYS[new Date(`${it.workDate}T00:00:00Z`).getUTCDay()];
                return (
                  <div
                    key={i}
                    className="paper-row"
                    style={{
                      gridTemplateColumns: '28mm 14mm 18mm 1fr',
                      paddingTop: '1mm',
                      paddingBottom: '1mm',
                    }}
                  >
                    <div>{fmtDate(it.workDate)}</div>
                    <div className="muted">{day}</div>
                    <div className="paper-num">{formatQty(it.hours)}</div>
                    <div className="paper-line-sub">{it.note}</div>
                  </div>
                );
              }
              const sum = timesheetTotal(it.line.timesheet.map((t) => t.hours));
              const matches = sum === hundredths(it.line.quantity || '0');
              return (
                <div
                  key={i}
                  className="paper-row"
                  style={{ gridTemplateColumns: '28mm 14mm 18mm 1fr', fontWeight: 600 }}
                >
                  <div>Total</div>
                  <div />
                  <div className="paper-num">{formatQty(String(sum / 100))}</div>
                  <div className="paper-line-sub" style={{ color: matches ? undefined : '#dc2626' }}>
                    {matches
                      ? 'hours, as billed on the invoice'
                      : `does not match the invoiced quantity (${formatQty(it.line.quantity)})`}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="paper-footer-abs">
            <Footer page={first + pi} pages={total} />
          </div>
        </div>
      ))}
    </>
  );
}
