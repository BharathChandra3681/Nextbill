import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { bankAccountSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import type { BankAccount } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/input';

export function BankAccountForm({
  account,
  currencies = ['INR', 'USD', 'EUR'],
  onDone,
}: {
  account?: BankAccount | null;
  currencies?: string[];
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const form = useZodForm(bankAccountSchema, {
    label: account?.label ?? '',
    accountName: account?.accountName ?? '',
    bankName: account?.bankName ?? '',
    branch: account?.branch ?? '',
    accountNumber: account?.accountNumber ?? '',
    ifsc: account?.ifsc ?? '',
    swift: account?.swift ?? '',
    iban: account?.iban ?? '',
    currency: account?.currency ?? 'INR',
    upiId: account?.upiId ?? '',
    isDefaultForCurrency: account?.isDefaultForCurrency ?? true,
    isActive: account?.isActive ?? true,
  });
  const { register, handleSubmit, formState, watch } = form;
  const e = formState.errors;
  const currency = watch('currency');

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (account) await api.put(`/api/bank-accounts/${account.id}`, values);
      else await api.post('/api/bank-accounts', values);
      await qc.invalidateQueries({ queryKey: ['bank-accounts'] });
      toast.success('Bank account saved');
      onDone?.();
    } catch (err) {
      applyServerErrors(form, err);
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Label" error={e.label?.message} hint='Shown in pickers, e.g. "HDFC current (INR)"'>
          <Input {...register('label')} />
        </Field>
        <Field label="Currency" error={e.currency?.message}>
          <Select {...register('currency')}>
            {[...currencies, 'ANY'].map((c) => (
              <option key={c} value={c}>
                {c === 'ANY' ? 'Any currency' : c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Account name" error={e.accountName?.message}>
          <Input {...register('accountName')} />
        </Field>
        <Field label="Bank name" error={e.bankName?.message}>
          <Input {...register('bankName')} />
        </Field>
        <Field label="Account number" error={e.accountNumber?.message}>
          <Input {...register('accountNumber')} />
        </Field>
        <Field label="Branch" error={e.branch?.message}>
          <Input {...register('branch')} />
        </Field>
        <Field label={currency === 'INR' ? 'IFSC' : 'IFSC (optional)'} error={e.ifsc?.message}>
          <Input {...register('ifsc')} className="uppercase" />
        </Field>
        <Field label="SWIFT / BIC" error={e.swift?.message}>
          <Input {...register('swift')} className="uppercase" />
        </Field>
        <Field label="IBAN" error={e.iban?.message}>
          <Input {...register('iban')} />
        </Field>
        <Field
          label="UPI ID (INR only)"
          error={e.upiId?.message}
          hint="Prints a UPI QR code for the exact amount on INR invoices."
        >
          <Input {...register('upiId')} placeholder="company@hdfcbank" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-4">
        <Checkbox {...register('isDefaultForCurrency')} label="Default account for this currency" />
        <Checkbox {...register('isActive')} label="Active" />
      </div>
      <div className="flex justify-end gap-2">
        {onDone && (
          <Button variant="outline" onClick={onDone}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Saving…' : 'Save account'}
        </Button>
      </div>
    </form>
  );
}
