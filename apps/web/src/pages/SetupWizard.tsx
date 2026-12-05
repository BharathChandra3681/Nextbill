import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { setupUserSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { applyServerErrors, errorText, useZodForm } from '@/lib/form';
import { useBankAccounts, useCompany, useEmailSettings } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { CompanyProfileForm, ImageUpload } from '@/components/forms/CompanyProfileForm';
import { BankAccountForm } from '@/components/forms/BankAccountForm';
import { EmailSettingsForm } from '@/components/forms/EmailSettingsForm';

const STEPS = ['Create login', 'Company profile', 'Bank accounts', 'Email settings'];

export function SetupWizard() {
  const me = useMe();
  const loggedIn = Boolean(me.data?.user);
  const [step, setStep] = useState(loggedIn ? 1 : 0);
  const current = loggedIn ? Math.max(step, 1) : 0;

  return (
    <div className="mx-auto max-w-3xl p-4 md:p-8">
      <h1 className="text-xl font-semibold">Welcome — let's set up your billing</h1>
      <p className="mt-1 text-sm text-slate-500">
        Four quick steps. You can change everything later in Settings.
      </p>
      <ol className="my-6 flex flex-wrap gap-2">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={cn(
              'flex items-center gap-2 rounded-full border px-3 py-1 text-xs',
              i === current
                ? 'border-brand-500 bg-brand-50 text-brand-700'
                : i < current
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 text-slate-500',
            )}
          >
            {i < current ? <Check className="size-3" /> : <span>{i + 1}</span>}
            {s}
          </li>
        ))}
      </ol>
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {current === 0 && <StepLogin />}
        {current === 1 && <StepCompany onNext={() => setStep(2)} />}
        {current === 2 && <StepBanks onBack={() => setStep(1)} onNext={() => setStep(3)} />}
        {current === 3 && <StepEmail onBack={() => setStep(2)} />}
      </div>
    </div>
  );
}

function StepLogin() {
  const qc = useQueryClient();
  const form = useZodForm(setupUserSchema, { email: '', password: '', confirm: '' });
  const { register, handleSubmit, formState } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (values) => {
    try {
      await api.post('/api/setup/user', values);
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <form onSubmit={onSubmit} className="max-w-sm space-y-4">
      <h2 className="font-medium">1. Create your login</h2>
      <Field label="Email" error={e.email?.message}>
        <Input type="email" autoComplete="username" autoFocus {...register('email')} />
      </Field>
      <Field label="Password" error={e.password?.message} hint="At least 12 characters.">
        <Input type="password" autoComplete="new-password" {...register('password')} />
      </Field>
      <Field label="Confirm password" error={e.confirm?.message}>
        <Input type="password" autoComplete="new-password" {...register('confirm')} />
      </Field>
      <Button type="submit" disabled={formState.isSubmitting}>
        Create login
      </Button>
    </form>
  );
}

function StepCompany({ onNext }: { onNext: () => void }) {
  const company = useCompany();
  if (company.isLoading) return null;
  return (
    <div className="space-y-6">
      <h2 className="font-medium">2. Company profile</h2>
      <CompanyProfileForm company={company.data ?? null} onSaved={onNext} submitLabel="Save and continue" />
      {company.data && (
        <div className="border-t border-slate-100 pt-4">
          <h3 className="mb-2 text-sm font-medium">Logo</h3>
          <ImageUpload kind="logo" present={company.data.hasLogo} />
          <div className="mt-4 flex justify-end">
            <Button variant="outline" onClick={onNext}>
              Continue
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StepBanks({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const banks = useBankAccounts();
  const [adding, setAdding] = useState(false);
  const list = banks.data ?? [];
  return (
    <div className="space-y-4">
      <h2 className="font-medium">3. Bank accounts</h2>
      <p className="text-sm text-slate-500">
        Add one account per currency you bill in. The default account for the invoice's currency is printed on
        the invoice.
      </p>
      {list.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {list.map((b) => (
            <li key={b.id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>
                <b>{b.label}</b> · {b.bankName} · {b.accountNumber}
              </span>
              <span className="text-xs text-slate-500">
                {b.currency}
                {b.isDefaultForCurrency ? ' · default' : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding || list.length === 0 ? (
        <div className="rounded-md border border-slate-200 p-4">
          <BankAccountForm key={list.length} onDone={list.length > 0 ? () => setAdding(false) : undefined} />
        </div>
      ) : (
        <Button variant="outline" onClick={() => setAdding(true)}>
          + Add another account
        </Button>
      )}
      <div className="flex justify-between border-t border-slate-100 pt-4">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button onClick={onNext} disabled={list.length === 0}>
          Continue
        </Button>
      </div>
    </div>
  );
}

function StepEmail({ onBack }: { onBack: () => void }) {
  const settings = useEmailSettings();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const finish = async () => {
    try {
      await api.post('/api/settings/complete-setup');
      await qc.invalidateQueries({ queryKey: ['me'] });
      navigate('/', { replace: true });
      toast.success('All set. The standard services are loaded.');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  return (
    <div className="space-y-4">
      <h2 className="font-medium">4. Email settings (optional)</h2>
      {settings.data && <EmailSettingsForm settings={settings.data} submitLabel="Save" showTest={false} />}
      <div className="flex justify-between border-t border-slate-100 pt-4">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={finish}>
            Skip for now
          </Button>
          <Button onClick={finish}>Finish setup</Button>
        </div>
      </div>
    </div>
  );
}
