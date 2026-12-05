import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { paperDocToDraft } from '@/components/paper/convert';
import type { DocumentViewResponse, PaperDoc } from '@/components/paper/types';
import { api } from '@/lib/api';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const meaningful = (d: PaperDoc) => Boolean(d.clientId) || d.lines.some((l) => l.title.trim() || l.rateMinor);

/**
 * Saves drafts 1.5 s after typing stops, on blur (saveNow), and with a keepalive
 * request when the tab is hidden/closed so nothing typed is lost.
 */
export function useAutosave(
  doc: PaperDoc,
  version: number,
  enabled: boolean,
  onCreated: (id: string) => void,
) {
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ doc, version });
  const idRef = useRef<string | null>(doc.id);
  const saved = useRef(version);
  const [savedVersion, setSavedVersion] = useState(version);
  const inFlight = useRef(false);
  const selfRef = useRef<() => Promise<void>>(async () => {});
  const again = useRef(false);

  useLayoutEffect(() => {
    latest.current = { doc, version };
    if (doc.id && !idRef.current) idRef.current = doc.id;
  });

  const saveNow = useCallback(async () => {
    const { doc: d, version: v } = latest.current;
    if (!enabled || v === saved.current) return;
    if (!idRef.current && !meaningful(d)) return;
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    setState('saving');
    try {
      const body = paperDocToDraft(d);
      if (!idRef.current) {
        const view = await api.post<DocumentViewResponse>('/api/documents', body);
        idRef.current = view.document.id;
        onCreated(view.document.id);
      } else {
        await api.put(`/api/documents/${idRef.current}`, body);
      }
      saved.current = v;
      setSavedVersion(v);
      setState('saved');
      setError(null);
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      inFlight.current = false;
      if (again.current) {
        again.current = false;
        queueMicrotask(() => void selfRef.current());
      }
    }
  }, [enabled, onCreated]);

  useLayoutEffect(() => {
    selfRef.current = saveNow;
  }, [saveNow]);

  // Debounced save after typing stops.
  useEffect(() => {
    if (!enabled || version === saved.current) return;
    const t = window.setTimeout(() => void saveNow(), 1500);
    return () => window.clearTimeout(t);
  }, [version, enabled, saveNow]);

  // Flush when the tab is hidden or closed.
  useEffect(() => {
    if (!enabled) return;
    const flush = () => {
      const { doc: d, version: v } = latest.current;
      if (v === saved.current || !idRef.current) return;
      void fetch(`/api/documents/${idRef.current}`, {
        method: 'PUT',
        keepalive: true,
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'billing-app' },
        body: JSON.stringify(paperDocToDraft(d)),
      });
      saved.current = v;
    };
    const onHide = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [enabled]);

  return { state, error, saveNow, dirty: version !== savedVersion };
}
