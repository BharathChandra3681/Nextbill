import { useState, type ComponentType } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BellRing, Mail } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { EmailDialog } from '@/components/EmailDialog';
import type { DocumentViewResponse, PaperDoc } from '@/components/paper/types';

type Props = { doc: PaperDoc; view: DocumentViewResponse; onReload: () => void };

function EmailButtons({ doc, view }: Props) {
  const [open, setOpen] = useState<'document' | 'reminder' | null>(null);
  const canRemind =
    doc.status === 'issued' &&
    doc.docType === 'invoice' &&
    (doc.paymentStatus === 'unpaid' || doc.paymentStatus === 'partial');
  return (
    <>
      {doc.status === 'issued' && (
        <Button variant="outline" onClick={() => setOpen('document')}>
          <Mail /> Email
        </Button>
      )}
      {canRemind && (
        <Button variant="outline" onClick={() => setOpen('reminder')}>
          <BellRing /> Send reminder
        </Button>
      )}
      <EmailDialog
        documentId={view.document.id}
        kind={open ?? 'document'}
        open={open !== null}
        onOpenChange={(o) => !o && setOpen(null)}
      />
    </>
  );
}

type TimelineItem = {
  at: string;
  kind: 'activity' | 'email';
  text: string;
  status?: string;
  error?: string | null;
};

function Timeline({ view }: Props) {
  const { data } = useQuery({
    queryKey: ['timeline', view.document.id],
    queryFn: () => api.get<TimelineItem[]>(`/api/documents/${view.document.id}/timeline`),
  });
  if (!data?.length) return null;
  return (
    <div className="order-last space-y-1.5 rounded-md border border-slate-200 p-2.5 text-xs lg:w-full">
      <div className="font-medium text-slate-700">Timeline</div>
      {data.map((t, i) => (
        <div
          key={i}
          className={t.kind === 'email' && t.status === 'failed' ? 'text-red-700' : 'text-slate-600'}
        >
          <div>
            {t.text}
            {t.kind === 'email' && t.status !== 'sent' ? ` — ${t.status}` : ''}
          </div>
          <div className="text-slate-400">{fmtDateTime(t.at)}</div>
          {t.error && <div className="text-red-600">{t.error}</div>}
        </div>
      ))}
    </div>
  );
}

/** Extra controls for issued documents. */
export const issuedExtras: Array<ComponentType<Props>> = [EmailButtons, Timeline];
