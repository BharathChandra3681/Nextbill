import { useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { InvoicePaper } from '@/components/paper/InvoicePaper';
import { viewToPaperContext, viewToPaperDoc } from '@/components/paper/convert';
import type { DocumentViewResponse } from '@/components/paper/types';
import { printExtras } from './extras';

type PrintView = DocumentViewResponse & { logoDataUrl: string | null; signatureDataUrl: string | null };

declare global {
  interface Window {
    __PAPER_READY__?: boolean | string;
  }
}

/**
 * Print-only route used by the PDF engine: /print/documents/:id?token=…
 * Renders the same InvoicePaper in print mode and sets window.__PAPER_READY__ once laid out.
 */
export default function PrintDocumentPage() {
  const { kind = 'documents', id = '' } = useParams();
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const q = useQuery({
    queryKey: ['print', kind, id, token],
    queryFn: () => api.get<PrintView>(`/api/print/${kind}/${id}?token=${encodeURIComponent(token)}`),
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });

  useEffect(() => {
    document.documentElement.style.background = 'white';
    document.body.style.background = 'white';
    document.body.style.margin = '0';
  }, []);
  useEffect(() => {
    if (q.error) window.__PAPER_READY__ = `error: ${q.error.message}`;
  }, [q.error]);

  if (!q.data) return null;
  const extra = printExtras[kind];
  if (extra) return extra(q.data);
  const view = q.data;
  const doc = viewToPaperDoc(view);
  const { ctx, lineResult } = viewToPaperContext(view, {
    logoUrl: view.logoDataUrl,
    signatureUrl: view.signatureDataUrl,
  });
  return (
    <InvoicePaper
      mode="print"
      doc={doc}
      ctx={ctx}
      lineResult={lineResult}
      onReady={() => (window.__PAPER_READY__ = true)}
    />
  );
}
