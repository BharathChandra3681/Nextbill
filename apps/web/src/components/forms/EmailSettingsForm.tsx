import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { emailSettingsSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, errorText, useZodForm } from '@/lib/form';
import type { EmailSettings } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/input';

export function EmailSettingsForm({
  settings,
  onSaved,
  submitLabel = 'Save',
  showTest = true,
}: {
  settings: EmailSettings;
  onSaved?: () => void;
  submitLabel?: string;
  showTest?: boolean;
}) {
  const qc = useQueryClient();
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const form = useZodForm(emailSettingsSchema, {
    smtpHost: settings.smtpHost,
    smtpPort: settings.smtpPort,
    smtpSecure: settings.smtpSecure,
    smtpUser: settings.smtpUser ?? '',
    smtpPassword: '',
    fromName: settings.fromName ?? '',
    fromEmail: settings.fromEmail ?? '',
    replyTo: settings.replyTo ?? '',
    bccSelf: settings.bccSelf,
  });
  const { register, handleSubmit, formState, setValue } = form;
  const e = formState.errors;

  const onSubmit = handleSubmit(async (values) => {
    try {
      await api.put('/api/settings/email', values);
      await qc.invalidateQueries({ queryKey: ['email-settings'] });
      setValue('smtpPassword', '');
      toast.success('Email settings saved');
      onSaved?.();
    } catch (err) {
      applyServerErrors(form, err);
    }
  });

  const sendTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await api.post<{ message: string }>('/api/settings/email/test');
      setTestResult({ ok: true, message: r.message });
    } catch (err) {
      setTestResult({ ok: false, message: errorText(err) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p className="rounded-md bg-slate-50 p-3 text-xs text-slate-600">
        GoDaddy Workspace Email: host <b>smtpout.secureserver.net</b>, port <b>465</b> with SSL (or 587 with
        STARTTLS), username = the full email address. Turn on <b>SMTP Authentication</b> for the mailbox in
        the GoDaddy dashboard (Advanced Settings) first.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="SMTP host" error={e.smtpHost?.message}>
          <Input {...register('smtpHost')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Port" error={e.smtpPort?.message}>
            <Input type="number" {...register('smtpPort', { valueAsNumber: true })} />
          </Field>
          <div className="flex items-end pb-2">
            <Checkbox {...register('smtpSecure')} label="SSL (465)" />
          </div>
        </div>
        <Field label="Username" error={e.smtpUser?.message}>
          <Input {...register('smtpUser')} autoComplete="off" />
        </Field>
        <Field
          label="Password"
          error={e.smtpPassword?.message}
          hint={
            settings.hasPassword ? 'Saved. Leave blank to keep it.' : 'Stored encrypted; never shown again.'
          }
        >
          <Input type="password" {...register('smtpPassword')} autoComplete="new-password" />
        </Field>
        <Field label="From name" error={e.fromName?.message}>
          <Input {...register('fromName')} />
        </Field>
        <Field label="From email" error={e.fromEmail?.message}>
          <Input type="email" {...register('fromEmail')} />
        </Field>
        <Field label="Reply-to (optional)" error={e.replyTo?.message}>
          <Input type="email" {...register('replyTo')} />
        </Field>
        <div className="flex items-end pb-2">
          <Checkbox {...register('bccSelf')} label="Bcc myself on every email" />
        </div>
      </div>
      {testResult && (
        <pre
          className={`rounded-md p-3 text-xs whitespace-pre-wrap ${testResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}
        >
          {testResult.message}
        </pre>
      )}
      <div className="flex justify-end gap-2">
        {showTest && (
          <Button variant="outline" onClick={sendTest} disabled={testing}>
            {testing ? 'Sending…' : 'Send test email'}
          </Button>
        )}
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}
