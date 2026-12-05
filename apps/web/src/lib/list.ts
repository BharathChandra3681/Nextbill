import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { api, qs } from './api';
import { downloadBlob } from './utils';

/** List state (search, filters, sort, page) kept in the URL so it survives reloads and back/forward. */
export function useListState(defaults: Record<string, string> = {}) {
  const [sp, setSp] = useSearchParams();
  const params = useMemo(() => {
    const out: Record<string, string> = { ...defaults };
    sp.forEach((v, k) => (out[k] = v));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const set = useCallback(
    (patch: Record<string, string | undefined | null>, resetPage = true) => {
      setSp(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === undefined || v === null || v === '') next.delete(k);
            else next.set(k, v);
          }
          if (resetPage && !('page' in patch)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSp],
  );

  return {
    params,
    set,
    page: Number(params.page ?? 1),
    sort: params.sort,
    dir: params.dir as 'asc' | 'desc' | undefined,
    onSort: (sort: string, dir: 'asc' | 'desc') => set({ sort, dir }),
    onPage: (page: number) => set({ page: String(page) }, false),
    query: qs(params),
  };
}

export async function downloadCsv(url: string, params: Record<string, string>, filename: string) {
  const blob = await api.blob(url + qs({ ...params, format: 'csv', page: undefined }));
  downloadBlob(blob, filename);
}

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };
