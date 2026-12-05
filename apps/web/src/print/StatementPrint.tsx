import { useEffect } from 'react';
import { formatMoney, KNOWN_CURRENCIES } from '@billing/shared';
import '@/components/paper/paper.css';
import { Footer, Letterhead } from '@/components/paper/blocks';
import type { CompanySnap, PaperContext } from '@/components/paper/types';
import { fmtDate } from '@/lib/utils';

export type StatementData = {
  statement: {
    client: { id: string; displayName: string };
    from: string;
    to: string;
    currencies: Array<{
      currency: string;
      opening: number;
      billed: number;
      received: number;
      closing: number;
      entries: Array<{
        date: string;
        kind: string;
        reference: string;
        debit: number;
        credit: number;
        balance: number;
      }>;
    }>;
  };
  company: CompanySnap;
  logoDataUrl: string | null;
};

type Item =
  | { kind: 'head'; currency: string; opening: number }
  | {
      kind: 'row';
      currency: string;
      date: string;
      entry: string;
      reference: string;
      debit: number;
      credit: number;
      balance: number;
    }
  | { kind: 'foot'; currency: string; billed: number; received: number; closing: number };

const ROWS_FIRST = 24;
const ROWS_NEXT = 34;
const cur = (c: string) => KNOWN_CURRENCIES[c] ?? { code: c, symbol: c + ' ', minorDigits: 2 };
const COLS = '24mm 26mm 1fr 30mm 30mm 32mm';

/** Statement of account in the same A4 paper style (letterhead, footer, page numbers). */
export function StatementPaper({ data, onReady }: { data: StatementData; onReady?: () => void }) {
  const s = data.statement;
  const items: Item[] = [];
  for (const c of s.currencies) {
    items.push({ kind: 'head', currency: c.currency, opening: c.opening });
    for (const e of c.entries)
      items.push({
        kind: 'row',
        currency: c.currency,
        date: e.date,
        entry: e.kind,
        reference: e.reference,
        debit: e.debit,
        credit: e.credit,
        balance: e.balance,
      });
    items.push({
      kind: 'foot',
      currency: c.currency,
      billed: c.billed,
      received: c.received,
      closing: c.closing,
    });
  }
  const pages: Item[][] = [[]];
  let used = 0;
  for (const it of items) {
    const cost = it.kind === 'row' ? 1 : 2;
    const cap = pages.length === 1 ? ROWS_FIRST : ROWS_NEXT;
    if (used + cost > cap) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1]!.push(it);
    used += cost;
  }
  useEffect(() => {
    if (!onReady) return;
    void document.fonts.ready.then(() => setTimeout(onReady, 200));
  }, [onReady]);
  const ctx = { company: data.company, logoUrl: data.logoDataUrl } as unknown as PaperContext;
  return (
    <div className="paper-root mode-print" style={{ ['--accent' as string]: data.company.accentColor }}>
      {pages.map((page, pi) => (
        <div className="paper-sheet" key={pi}>
          <div className="paper-content">
            {pi === 0 && (
              <>
                <Letterhead ctx={ctx} />
                <div className="paper-title">
                  <h1>STATEMENT OF ACCOUNT</h1>
                  <div className="subtitle">
                    {fmtDate(s.from)} – {fmtDate(s.to)}
                  </div>
                </div>
                <div style={{ marginBottom: '4mm' }}>
                  <div className="paper-label">Client</div>
                  <div className="paper-billto-name">{s.client.displayName}</div>
                </div>
              </>
            )}
            {page.map((it, i) => {
              if (it.kind === 'head')
                return (
                  <div key={i} style={{ marginTop: i > 0 ? '4mm' : 0 }}>
                    <div className="paper-row paper-thead" style={{ gridTemplateColumns: COLS }}>
                      <div>Date</div>
                      <div>Entry</div>
                      <div>Reference</div>
                      <div className="paper-num">Billed</div>
                      <div className="paper-num">Received</div>
                      <div className="paper-num">Balance ({it.currency})</div>
                    </div>
                    <div className="paper-row" style={{ gridTemplateColumns: COLS }}>
                      <div>{fmtDate(s.from)}</div>
                      <div style={{ gridColumn: '2 / 6' }}>Opening balance</div>
                      <div className="paper-num">{formatMoney(it.opening, cur(it.currency))}</div>
                    </div>
                  </div>
                );
              if (it.kind === 'row')
                return (
                  <div key={i} className="paper-row" style={{ gridTemplateColumns: COLS }}>
                    <div>{fmtDate(it.date)}</div>
                    <div>{it.entry}</div>
                    <div>{it.reference}</div>
                    <div className="paper-num">{it.debit ? formatMoney(it.debit, cur(it.currency)) : ''}</div>
                    <div className="paper-num">
                      {it.credit ? formatMoney(it.credit, cur(it.currency)) : ''}
                    </div>
                    <div className="paper-num">{formatMoney(it.balance, cur(it.currency))}</div>
                  </div>
                );
              return (
                <div key={i} className="paper-row" style={{ gridTemplateColumns: COLS, fontWeight: 700 }}>
                  <div>{fmtDate(s.to)}</div>
                  <div style={{ gridColumn: '2 / 4' }}>Closing balance</div>
                  <div className="paper-num">{formatMoney(it.billed, cur(it.currency))}</div>
                  <div className="paper-num">{formatMoney(it.received, cur(it.currency))}</div>
                  <div className="paper-num" style={{ color: 'var(--accent)' }}>
                    {formatMoney(it.closing, cur(it.currency))}
                  </div>
                </div>
              );
            })}
            {s.currencies.length === 0 && <p className="muted">No transactions in this period.</p>}
          </div>
          <div className="paper-footer-abs">
            <Footer page={pi + 1} pages={pages.length} />
          </div>
        </div>
      ))}
    </div>
  );
}
