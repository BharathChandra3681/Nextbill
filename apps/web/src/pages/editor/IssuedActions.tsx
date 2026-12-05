import { useEffect, type MutableRefObject } from 'react';
import type { DocumentViewResponse, PaperDoc } from '@/components/paper/types';

/** Actions for issued documents — filled in by Phase 5 onwards. */
export function IssuedActions({
  doc,
  pdfRef,
}: {
  doc: PaperDoc;
  view: DocumentViewResponse;
  pdfRef: MutableRefObject<() => void>;
}) {
  useEffect(() => {
    pdfRef.current = () => {};
  });
  return <div className="text-sm text-slate-600">{doc.number}</div>;
}
