import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { changePasswordSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { applyServerErrors, errorText, useZodForm } from '@/lib/form';
import { useCompany } from '@/lib/queries';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';

export function SecuritySettings() {
  return (
    <div className="space-y-4">
      <PasswordCard />
      <TwoFactorCard />
      <SessionCard />
    </div>
  );
}

function PasswordCard() {
  const form = useZodForm(changePasswordSchema, { current: '', password: '', confirm: '' });
  const { register, handleSubmit, formState, reset } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (v) => {
    try {
      await api.post('/api/auth/password', v);
      reset();
      toast.success('Password changed. Other sessions were signed out.');
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid max-w-md gap-3">
          <Field label="Current password" error={e.current?.message}>
            <Input type="password" autoComplete="current-password" {...register('current')} />
          </Field>
          <Field label="New password" error={e.password?.message} hint="At least 12 characters.">
            <Input type="password" autoComplete="new-password" {...register('password')} />
          </Field>
          <Field label="Confirm new password" error={e.confirm?.message}>
            <Input type="password" autoComplete="new-password" {...register('confirm')} />
          </Field>
          <div>
            <Button type="submit" disabled={formState.isSubmitting}>
              Change password
            </Button>
          </div>
          <p className="text-xs text-slate-500">
            Forgot it? There is no email reset: run <code>pnpm reset-password</code> on the server.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

function TwoFactorCard() {
  const me = useMe();
  const qc = useQueryClient();
  const enabled = me.data?.user?.totpEnabled;
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [password, setPassword] = useState('');

  const start = async () => setSetup(await api.post('/api/auth/totp/setup'));
  const confirm = async () => {
    try {
      const r = await api.post<{ recoveryCodes: string[] }>('/api/auth/totp/enable', { code });
      setCodes(r.recoveryCodes);
      setSetup(null);
      setCode('');
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const disable = async () => {
    try {
      await api.post('/api/auth/totp/disable', { password });
      setPassword('');
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success('Two-factor login turned off');
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Two-factor login (authenticator app)</CardTitle>
        <span className={enabled ? 'text-xs font-medium text-emerald-700' : 'text-xs text-slate-500'}>
          {enabled ? 'On' : 'Off'}
        </span>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {codes && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
            <p className="font-medium text-amber-900">
              Save these recovery codes now. Each works once if you lose your phone.
            </p>
            <pre className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm sm:grid-cols-5">
              {codes.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </pre>
            <Button size="sm" variant="outline" className="mt-2" onClick={() => setCodes(null)}>
              I have saved them
            </Button>
          </div>
        )}
        {!enabled && !setup && (
          <>
            <p className="text-slate-600">
              Use Google Authenticator, Microsoft Authenticator or similar for a 6-digit code at login.
            </p>
            <Button onClick={start}>Set up two-factor login</Button>
          </>
        )}
        {setup && (
          <div className="flex flex-wrap items-start gap-6">
            <img
              src={setup.qrDataUrl}
              alt="QR code for your authenticator app"
              className="h-44 w-44 rounded border"
            />
            <div className="space-y-2">
              <p>1. Scan the QR code with your authenticator app.</p>
              <p className="text-xs text-slate-500">
                Or enter this key: <code className="break-all">{setup.secret}</code>
              </p>
              <p>2. Enter the 6-digit code it shows:</p>
              <div className="flex gap-2">
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  maxLength={6}
                  className="w-32"
                  aria-label="Code"
                />
                <Button onClick={confirm}>Turn on</Button>
              </div>
            </div>
          </div>
        )}
        {enabled && (
          <div className="flex max-w-md items-end gap-2">
            <Field label="Password to turn it off" className="flex-1">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Button variant="outline" onClick={disable} disabled={!password}>
              Turn off
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SessionCard() {
  const company = useCompany();
  const qc = useQueryClient();
  const [hours, setHours] = useState<number | null>(null);
  const value = hours ?? company.data?.sessionIdleHours ?? 12;
  const save = async () => {
    try {
      await api.put('/api/settings/company/session', { sessionIdleHours: value });
      await qc.invalidateQueries({ queryKey: ['company'] });
      toast.success('Saved');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Session</CardTitle>
      </CardHeader>
      <CardContent className="flex items-end gap-2">
        <Field
          label="Sign out after this many idle hours"
          hint="Sessions also end 7 days after login."
          className="w-72"
        >
          <Input
            type="number"
            min={1}
            max={168}
            value={value}
            onChange={(e) => setHours(Number(e.target.value))}
          />
        </Field>
        <Button variant="outline" onClick={save}>
          Save
        </Button>
      </CardContent>
    </Card>
  );
}
