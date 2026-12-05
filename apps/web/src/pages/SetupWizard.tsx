import { useQueryClient } from '@tanstack/react-query';
import { setupUserSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';

/** First run: create the single login. The company profile, services and templates are already loaded. */
export function SetupWizard() {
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
    <div className="flex min-h-full items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <h1 className="text-lg font-semibold">Create your login</h1>
          <p className="text-sm text-slate-500">Ziensys billing — first run</p>
        </div>
        <Field label="Email" error={e.email?.message}>
          <Input type="email" autoComplete="username" autoFocus {...register('email')} />
        </Field>
        <Field label="Password" error={e.password?.message} hint="At least 12 characters.">
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label="Confirm password" error={e.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirm')} />
        </Field>
        <Button type="submit" className="w-full" disabled={formState.isSubmitting}>
          Create login
        </Button>
      </form>
    </div>
  );
}
