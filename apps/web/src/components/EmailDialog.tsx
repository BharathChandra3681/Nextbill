import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Paperclip } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/form';
import { useMe } from '@/lib/auth';
import { Button } from './ui/button';
import { Checkbox, Field, Input, Textarea } from './ui/input';
import { Dialog, DialogContent, DialogFooter } from './ui/dialog';

type Draft = {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  attachmentName: string;
  hasTimesheet: boolean;
  kind: 'document' | 'reminder';
};

const split = (s: string) =>
  s
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);

export function EmailDialog({
  documentId,
  kind,
  open,
  onOpenChange,
}: {
  documentId: string;
  kind: 'document' | 'reminder';
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const draft = useQuery({
    queryKey: ['email-draft', documentId, kind],
    queryFn: () => api.get<Draft>(`/api/documents/${documentId}/email-draft?kind=${kind}`),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={kind === 'reminder' ? 'Send payment reminder' : 'Email document'}
        className="max-w-2xl"
      >
        {draft.error && <p className="text-sm text-red-600">{draft.error.message}</p>}
        {draft.data && (
          <EmailForm documentId={documentId} draft={draft.data} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EmailForm({ documentId, draft, onDone }: { documentId: string; draft: Draft; onDone: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const [to, setTo] = useState(draft.to.join(', '));
  const [cc, setCc] = useState(draft.cc.join(', '));
  const [bcc, setBcc] = useState(draft.bcc.join(', '));
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [attachTimesheet, setAttachTimesheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});

  const send = async () => {
    setBusy(true);
    setFields({});
    try {
      const r = await api.post<{ status: 'sent' | 'queued' | 'failed'; error: string | null; to: string[] }>(
        `/api/documents/${documentId}/email`,
        {
          to: split(to),
          cc: split(cc),
          bcc: split(bcc),
          subject,
          body,
          attachTimesheet,
          kind: draft.kind,
        },
      );
      await qc.invalidateQueries({ queryKey: ['timeline', documentId] });
      await qc.invalidateQueries({ queryKey: ['email-failures'] });
      if (r.status === 'sent')
        toast.success(
          me.data?.emailMode === 'file'
            ? `Saved to the outbox (test mode) for ${r.to.join(', ')}`
            : `Emailed to ${r.to.join(', ')}`,
        );
      else if (r.status === 'queued')
        toast.warning(`Not sent yet — will retry automatically. ${r.error ?? ''}`);
      else toast.error(`Sending failed: ${r.error}`);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFields(err.fields);
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {me.data?.emailMode === 'file' && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Test mode: the email is written to storage/outbox as an .eml file and not sent.
        </p>
      )}
      <Field label="To" error={fields.to}>
        <Input value={to} onChange={(e) => setTo(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cc" error={fields.cc}>
          <Input value={cc} onChange={(e) => setCc(e.target.value)} />
        </Field>
        <Field label="Bcc" error={fields.bcc}>
          <Input value={bcc} onChange={(e) => setBcc(e.target.value)} />
        </Field>
      </div>
      <Field label="Subject" error={fields.subject}>
        <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
      </Field>
      <Field label="Message">
        <Textarea
          rows={12}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="font-mono text-xs"
        />
      </Field>
      <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600">
        <span className="inline-flex items-center gap-1">
          <Paperclip className="size-4" /> {draft.attachmentName}
        </span>
        {draft.hasTimesheet && (
          <Checkbox
            checked={attachTimesheet}
            onChange={(e) => setAttachTimesheet(e.target.checked)}
            label="Also attach the timesheet (CSV)"
          />
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={send} disabled={busy}>
          {busy ? 'Sending…' : 'Send'}
        </Button>
      </DialogFooter>
    </div>
  );
}
