import { useState, type ComponentType } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Mail, Repeat } from 'lucide-react';
import { toast } from 'sonner';
import { errorText } from '@/lib/form';
import { fmtDate } from '@/lib/utils';
import { Field, Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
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

type Schedule = { id: string; dayOfMonth: number; nextRunDate: string; isActive: boolean };

function Recurring({ doc, view }: Props) {
  const qc = useQueryClient();
  const id = view.document.id;
  const { data: schedule } = useQuery({
    queryKey: ['recurring', id],
    queryFn: () => api.get<Schedule | null>(`/api/documents/${id}/recurring`),
    enabled: doc.docType === 'invoice',
  });
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(1);
  if (doc.docType !== 'invoice' || doc.status !== 'issued') return null;
  const refresh = () => qc.invalidateQueries({ queryKey: ['recurring', id] });
  const create = async () => {
    try {
      await api.post(`/api/documents/${id}/recurring`, { dayOfMonth: day });
      await refresh();
      setOpen(false);
      toast.success('Recurring drafts scheduled');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const toggle = async (s: Schedule) => {
    await api.put(`/api/recurring/${s.id}`, { isActive: !s.isActive, dayOfMonth: s.dayOfMonth });
    await refresh();
  };
  if (schedule && schedule.isActive)
    return (
      <div className="rounded-md border border-violet-200 bg-violet-50 p-2.5 text-xs text-violet-900 lg:w-full">
        <div className="flex items-center gap-1 font-medium">
          <Repeat className="size-3.5" /> Recurring monthly on day {schedule.dayOfMonth}
        </div>
        <div>Next draft: {fmtDate(schedule.nextRunDate)} (never issued automatically)</div>
        <button className="mt-1 text-violet-700 underline" onClick={() => void toggle(schedule)}>
          Pause
        </button>
      </div>
    );
  return (
    <>
      <Button variant="outline" onClick={() => (schedule ? void toggle(schedule) : setOpen(true))}>
        <Repeat /> {schedule ? 'Resume recurring' : 'Make recurring'}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Make recurring"
          description="Every month a new draft is created from this invoice: same client, project, lines and rates, with the previous month as the period. Staff-augmentation hours are cleared so you type in the new month's hours. Nothing is issued automatically."
        >
          <Field label="Create the draft on day" hint="Day of the month (1–31)">
            <Input
              type="number"
              min={1}
              max={31}
              value={day}
              onChange={(e) => setDay(Number(e.target.value))}
              className="w-24"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={create}>Schedule</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Extra controls for issued documents. */
export const issuedExtras: Array<ComponentType<Props>> = [EmailButtons, Recurring, Timeline];
