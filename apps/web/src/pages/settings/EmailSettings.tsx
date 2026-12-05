import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { EMAIL_PLACEHOLDERS, type EmailTemplateKey } from '@billing/shared';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { errorText } from '@/lib/form';
import { useEmailSettings } from '@/lib/queries';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/input';
import { EmailSettingsForm } from '@/components/forms/EmailSettingsForm';

export function EmailSettings() {
  const s = useEmailSettings();
  const me = useMe();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Email (SMTP)</CardTitle>
        <span className="text-xs text-slate-500">
          Mode:{' '}
          <b>
            {me.data?.emailMode === 'smtp'
              ? 'live — sends for real'
              : 'test — writes .eml files to storage/outbox'}
          </b>{' '}
          (EMAIL_MODE in .env)
        </span>
      </CardHeader>
      <CardContent>{s.data && <EmailSettingsForm settings={s.data} />}</CardContent>
    </Card>
  );
}

type Template = { key: EmailTemplateKey; subject: string; body: string };
const TEMPLATE_LABELS: Record<EmailTemplateKey, string> = {
  invoice: 'Invoice',
  quotation: 'Quotation',
  proforma: 'Proforma invoice',
  credit_note: 'Credit note',
  receipt: 'Payment receipt',
  reminder_before: 'Reminder — before due date',
  reminder_after: 'Reminder — overdue',
};

export function TemplateSettings() {
  const { data } = useQuery({
    queryKey: ['email-templates'],
    queryFn: () => api.get<Template[]>('/api/email-templates'),
  });
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="text-xs text-slate-600">
          Placeholders:{' '}
          {EMAIL_PLACEHOLDERS.map((p) => (
            <code key={p} className="mr-1.5 inline-block rounded bg-slate-100 px-1">{`{{${p}}}`}</code>
          ))}
          <div className="mt-1">
            Amounts are inserted formatted with the currency (e.g. $7,560.00 or ₹1,06,250.00). Unknown
            placeholders stay visible.
          </div>
        </CardContent>
      </Card>
      {data?.map((t) => (
        <TemplateCard key={t.key} template={t} />
      ))}
    </div>
  );
}

function TemplateCard({ template }: { template: Template }) {
  const qc = useQueryClient();
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const save = async () => {
    try {
      await api.put(`/api/email-templates/${template.key}`, { subject, body });
      await qc.invalidateQueries({ queryKey: ['email-templates'] });
      toast.success('Template saved');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>{TEMPLATE_LABELS[template.key]}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Field label="Subject">
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Body">
          <Textarea
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="font-mono text-xs"
          />
        </Field>
        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={save}
            disabled={subject === template.subject && body === template.body}
          >
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

type Reminders = { enabled: boolean; daysBeforeDue: number[]; daysAfterDue: number[] };
const parseDays = (s: string) =>
  [
    ...new Set(
      s
        .split(/[,\s]+/)
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 0),
    ),
  ].sort((a, b) => a - b);

export function ReminderSettings() {
  const { data } = useQuery({
    queryKey: ['reminder-settings'],
    queryFn: () => api.get<Reminders>('/api/settings/reminders'),
  });
  if (!data) return null;
  return <ReminderForm initial={data} />;
}

function ReminderForm({ initial }: { initial: Reminders }) {
  const qc = useQueryClient();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [before, setBefore] = useState(initial.daysBeforeDue.join(', '));
  const [after, setAfter] = useState(initial.daysAfterDue.join(', '));
  const save = async () => {
    try {
      await api.put('/api/settings/reminders', {
        enabled,
        daysBeforeDue: parseDays(before),
        daysAfterDue: parseDays(after),
      });
      await qc.invalidateQueries({ queryKey: ['reminder-settings'] });
      toast.success('Reminder settings saved');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const runNow = async () => {
    try {
      const r = await api.post<{ sent: string[]; skipped: string[] }>('/api/reminders/run');
      toast.success(r.sent.length ? `Reminders sent for ${r.sent.join(', ')}` : 'No reminders due today');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment reminders</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-600">
          Every day at 10:00 India time, unpaid and partly paid invoices whose due date is N days ahead or N
          days past get a reminder with the PDF attached — at most one per invoice per day. Clients can be
          excluded on their page ("Send payment reminders").
        </p>
        <Checkbox
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          label="Send reminders automatically"
        />
        <div className="grid max-w-md grid-cols-2 gap-3">
          <Field label="Days before due date" hint="e.g. 3">
            <Input value={before} onChange={(e) => setBefore(e.target.value)} />
          </Field>
          <Field label="Days after due date" hint="e.g. 1, 7, 15">
            <Input value={after} onChange={(e) => setAfter(e.target.value)} />
          </Field>
        </div>
        <div className="flex justify-between">
          <Button variant="outline" onClick={runNow}>
            Run today's reminders now
          </Button>
          <Button onClick={save}>Save</Button>
        </div>
      </CardContent>
    </Card>
  );
}
