import type { ReactNode } from 'react';
import { ReceiptPrint, type ReceiptPrintData } from './ReceiptPrint';
import { StatementPaper, type StatementData } from './StatementPrint';

const ready = () => (window.__PAPER_READY__ = true);

/** Printable kinds other than documents. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const printExtras: Record<string, (data: any) => ReactNode> = {
  receipts: (data: ReceiptPrintData) => <ReceiptPrint data={data} onReady={ready} />,
  statements: (data: StatementData) => <StatementPaper data={data} onReady={ready} />,
};
