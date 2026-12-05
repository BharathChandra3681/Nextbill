import type { PaperDoc } from '@/components/paper/types';
import { blankLine, isBlank } from '@/components/paper/convert';

export type HistoryState = {
  doc: PaperDoc;
  past: PaperDoc[];
  future: PaperDoc[];
  tag: string;
  at: number;
  version: number;
};

export type HistoryAction =
  | { type: 'apply'; fn: (d: PaperDoc) => PaperDoc; tag?: string }
  | { type: 'reset'; doc: PaperDoc }
  | { type: 'undo' }
  | { type: 'redo' };

/** Keeps exactly one empty "next line" at the bottom of a draft. */
export function withNextLine(doc: PaperDoc, gstRate = '18.00'): PaperDoc {
  if (doc.status !== 'draft') return doc;
  const lines = [...doc.lines];
  while (lines.length > 1 && isBlank(lines[lines.length - 1]!) && isBlank(lines[lines.length - 2]!))
    lines.pop();
  if (lines.length === 0 || !isBlank(lines[lines.length - 1]!)) lines.push(blankLine(gstRate));
  return lines.length === doc.lines.length && lines.every((l, i) => l === doc.lines[i])
    ? doc
    : { ...doc, lines };
}

const LIMIT = 200;
const COALESCE_MS = 800;

export function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'reset':
      return { doc: withNextLine(action.doc), past: [], future: [], tag: '', at: 0, version: 0 };
    case 'apply': {
      const next = withNextLine(action.fn(state.doc));
      if (next === state.doc) return state;
      const now = Date.now();
      const tag = action.tag ?? '';
      const coalesce = tag !== '' && tag === state.tag && now - state.at < COALESCE_MS;
      return {
        doc: next,
        past: coalesce ? state.past : [...state.past, state.doc].slice(-LIMIT),
        future: [],
        tag,
        at: now,
        version: state.version + 1,
      };
    }
    case 'undo': {
      const prev = state.past[state.past.length - 1];
      if (!prev) return state;
      return {
        doc: prev,
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future],
        tag: '',
        at: 0,
        version: state.version + 1,
      };
    }
    case 'redo': {
      const next = state.future[0];
      if (!next) return state;
      return {
        doc: next,
        past: [...state.past, state.doc],
        future: state.future.slice(1),
        tag: '',
        at: 0,
        version: state.version + 1,
      };
    }
  }
}
