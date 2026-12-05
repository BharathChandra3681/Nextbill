import type { ReactNode } from 'react';

/** Other printable kinds (receipts, statements) register a renderer here in later phases. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const printExtras: Record<string, (data: any) => ReactNode> = {};
