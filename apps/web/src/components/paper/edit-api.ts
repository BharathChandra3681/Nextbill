import { createContext, useContext } from 'react';
import type { Option } from './Autocomplete';
import type { PaperDoc, PaperLine } from './types';

export type QuickClientInput = {
  displayName: string;
  kind: 'domestic' | 'foreign';
  stateCode?: string;
  countryCode?: string;
  gstin?: string;
  taxId?: string;
  email?: string;
  defaultCurrency?: string;
};

/** Everything the paper needs to edit a draft. Absent in print/read-only mode. */
export type PaperEditApi = {
  set: <K extends keyof PaperDoc>(key: K, value: PaperDoc[K]) => void;
  setLine: (key: string, patch: Partial<PaperLine>) => void;
  removeLine: (key: string) => void;
  moveLine: (fromKey: string, toKey: string) => void;
  /** Enter in the last field: go to the next row (creating it if needed). */
  nextRow: (key: string) => void;
  pickLineOption: (key: string, option: Option) => void;
  clientQuery: string;
  setClientQuery: (v: string) => void;
  pickClient: (id: string) => void;
  createClient: (input: QuickClientInput) => Promise<void>;
  setCurrency: (code: string) => void;
  setProject: (id: string | null) => void;
  clientOptions: Option[];
  lineOptions: Option[];
  projects: Array<{ id: string; name: string; poNumber: string | null }>;
  milestones: Array<{ id: string; name: string; label: string; amountMinor: number | null; status: string }>;
  banks: Array<{ id: string; label: string; currency: string }>;
  currencies: Array<{ code: string; symbol: string }>;
  /** Per-line hints such as "differs from rate card" or cap warnings. */
  lineHints: (line: PaperLine) => string[];
  registerField: (lineKey: string, field: string, el: HTMLElement | null) => void;
};

export const EditApiContext = createContext<PaperEditApi | null>(null);
export const useEditApi = () => useContext(EditApiContext);
