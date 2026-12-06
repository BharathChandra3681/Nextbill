import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { clientSchema, countryGroups, currencyForCountry, GST_STATES, validateGstin } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCurrencies } from '@/lib/queries';
import type { Client } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/input';

export function ClientForm({ client, onDone }: { client?: Client | null; onDone: (c: Client) => void }) {
  const qc = useQueryClient();
  const currencies = useCurrencies();
  const form = useZodForm(clientSchema, {
    displayName: client?.displayName ?? '',
    legalName: client?.legalName ?? '',
    kind: client?.kind ?? 'domestic',
    gstin: client?.gstin ?? '',
    pan: client?.pan ?? '',
    taxId: client?.taxId ?? '',
    addressLine1: client?.addressLine1 ?? '',
    addressLine2: client?.addressLine2 ?? '',
    city: client?.city ?? '',
    stateCode: client?.stateCode ?? '',
    stateName: client?.kind === 'foreign' ? (client?.stateName ?? '') : '',
    postalCode: client?.postalCode ?? '',
    countryCode: client?.countryCode ?? 'IN',
    defaultCurrency: client?.defaultCurrency ?? 'INR',
    contactName: client?.contactName ?? '',
    emailTo: (client?.emailTo ?? []).join(', '),
    emailCc: (client?.emailCc ?? []).join(', '),
    phone: client?.phone ?? '',
    paymentTermsDays: client?.paymentTermsDays ?? null,
    notes: client?.notes ?? '',
    remindersEnabled: client?.remindersEnabled ?? true,
    isActive: client?.isActive ?? true,
  });
  const { register, handleSubmit, formState, watch, setValue, clearErrors } = form;
  const e = formState.errors;
  const kind = watch('kind');
  const gstin = watch('gstin');

  useEffect(() => {
    if (kind !== 'domestic' || !gstin) return;
    const r = validateGstin(gstin);
    if (r.valid) {
      setValue('stateCode', r.stateCode, { shouldValidate: true });
      setValue('pan', r.pan);
    }
  }, [gstin, kind, setValue]);

  /**
   * Switching Indian ↔ Foreign clears the fields the other kind uses. They are hidden after the switch,
   * and a leftover value (e.g. a GSTIN typed before choosing Foreign) would otherwise block saving
   * with an error nobody can see.
   */
  const switchKind = (next: 'domestic' | 'foreign') => {
    if (next === 'foreign') {
      setValue('gstin', '');
      setValue('pan', '');
      setValue('stateCode', '');
      if (watch('countryCode') === 'IN') setValue('countryCode', '');
    } else {
      setValue('stateName', '');
      setValue('countryCode', 'IN');
      setValue('defaultCurrency', 'INR');
    }
    clearErrors(['gstin', 'pan', 'stateCode', 'stateName', 'countryCode', 'taxId']);
  };

  const onSubmit = handleSubmit(
    async (values) => {
      try {
        const saved = client
          ? await api.put<Client>(`/api/clients/${client.id}`, values)
          : await api.post<Client>('/api/clients', values);
        await qc.invalidateQueries({ queryKey: ['clients'] });
        await qc.invalidateQueries({ queryKey: ['client', saved.id] });
        toast.success('Client saved');
        onDone(saved);
      } catch (err) {
        applyServerErrors(form, err);
      }
    },
    (errors) => {
      // Never fail silently: list every problem, including any on a field that is not on screen.
      const messages = Object.values(errors)
        .map((er) => er?.message)
        .filter((m): m is string => typeof m === 'string' && m.length > 0);
      toast.error(messages.length ? `Could not save: ${messages.join(' · ')}` : 'Could not save the client');
    },
  );

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            value="domestic"
            {...register('kind', { onChange: () => switchKind('domestic') })}
            className="accent-brand-600"
          />{' '}
          Indian (domestic)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            value="foreign"
            {...register('kind', { onChange: () => switchKind('foreign') })}
            className="accent-brand-600"
          />{' '}
          Foreign
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Client name" error={e.displayName?.message}>
          <Input {...register('displayName')} autoFocus />
        </Field>
        <Field label="Legal name (if different)" error={e.legalName?.message}>
          <Input {...register('legalName')} />
        </Field>
        {kind === 'domestic' ? (
          <>
            <Field label="GSTIN" error={e.gstin?.message} hint="Leave empty for unregistered (B2C) clients.">
              <Input {...register('gstin')} className="uppercase" maxLength={15} />
            </Field>
            <Field label="PAN" error={e.pan?.message}>
              <Input {...register('pan')} className="uppercase" maxLength={10} />
            </Field>
          </>
        ) : (
          <Field
            label="VAT number / Tax ID"
            error={e.taxId?.message}
            hint="EU clients: their VAT number, e.g. NL123456789B01 — printed under their address."
            className="sm:col-span-2"
          >
            <Input {...register('taxId')} />
          </Field>
        )}
        <Field label="Address line 1" error={e.addressLine1?.message} className="sm:col-span-2">
          <Input {...register('addressLine1')} />
        </Field>
        <Field label="Address line 2" error={e.addressLine2?.message} className="sm:col-span-2">
          <Input {...register('addressLine2')} />
        </Field>
        <Field label="City" error={e.city?.message}>
          <Input {...register('city')} />
        </Field>
        <Field label="Postal code" error={e.postalCode?.message}>
          <Input {...register('postalCode')} />
        </Field>
        {kind === 'domestic' ? (
          <Field label="State" error={e.stateCode?.message}>
            <Select {...register('stateCode')}>
              <option value="">Choose a state…</option>
              {GST_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <>
            <Field label="State / region" error={e.stateName?.message}>
              <Input {...register('stateName')} />
            </Field>
            <Field label="Country" error={e.countryCode?.message}>
              <Select
                {...register('countryCode', {
                  // Pick the usual billing currency for the country (EUR in the euro area, GBP, CHF…).
                  onChange: (ev) => setValue('defaultCurrency', currencyForCountry(ev.target.value)),
                })}
              >
                <option value="">Choose a country…</option>
                {countryGroups().map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.countries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
          </>
        )}
        <Field label="Default currency" error={e.defaultCurrency?.message}>
          <Select {...register('defaultCurrency')}>
            {(currencies.data ?? [{ code: 'INR' }, { code: 'USD' }, { code: 'EUR' }]).map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Payment terms (days)"
          error={e.paymentTermsDays?.message}
          hint="Fills the invoice due date. Empty = no due date (you can still set one per invoice)."
        >
          <Input
            type="number"
            min={0}
            {...register('paymentTermsDays', {
              setValueAs: (v) => (v === '' || v === null ? null : Number(v)),
            })}
          />
        </Field>
        <Field label="Contact person" error={e.contactName?.message}>
          <Input {...register('contactName')} />
        </Field>
        <Field label="Phone" error={e.phone?.message}>
          <Input {...register('phone')} />
        </Field>
        <Field
          label="Email to"
          error={e.emailTo?.message as string | undefined}
          hint="Separate several with commas"
        >
          <Input {...register('emailTo')} />
        </Field>
        <Field label="Email cc" error={e.emailCc?.message as string | undefined}>
          <Input {...register('emailCc')} />
        </Field>
        <Field label="Notes" error={e.notes?.message} className="sm:col-span-2">
          <Textarea {...register('notes')} rows={2} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-4">
        <Checkbox {...register('remindersEnabled')} label="Send payment reminders" />
        <Checkbox {...register('isActive')} label="Active" />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Saving…' : 'Save client'}
        </Button>
      </div>
    </form>
  );
}
