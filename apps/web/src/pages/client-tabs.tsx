import type { ComponentType } from 'react';
import type { Client } from '@/lib/types';

/** Extra tabs on the client page (documents, payments, statement) — registered by later phases. */
export type ClientTab = 'overview' | 'projects' | 'rates' | 'documents' | 'payments' | 'statement';

export const clientTabs: Array<{
  value: ClientTab;
  label: string;
  Component: ComponentType<{ client: Client }>;
}> = [];
