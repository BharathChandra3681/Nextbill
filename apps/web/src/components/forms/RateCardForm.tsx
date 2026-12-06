import { Controller } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { rateCardSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCurrencies } from '@/lib/queries';
import type { Paged } from '@/lib/list';
import type { Project, RateCard, Service } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import { MoneyInput } from '@/components/MoneyInput';

export function RateCardForm({
  rateCard,
  clientId,
  currency,
  projects,
  onDone,
}: {
  rateCard?: RateCard | null;
  clientId: string;
  currency: string;
  projects: Project[];
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const currencies = useCurrencies();
  const services = useQuery({
    queryKey: ['services', ''],
    queryFn: () => api.get<Paged<Service>>('/api/services'),
  });
  const staffService = services.data?.items.find((s) => s.lineKind === 'staff_aug');
  const form = useZodForm(rateCardSchema, {
    clientId,
    projectId: rateCard?.projectId ?? null,
    roleName: rateCard?.roleName ?? '',
    serviceId: rateCard?.serviceId ?? staffService?.id ?? null,
    unit: rateCard?.unit ?? 'hour',
    rateMinor: rateCard?.rateMinor ?? 0,
    currency: rateCard?.currency ?? currency,
    overtimeRateMinor: rateCard?.overtimeRateMinor ?? null,
    maxUnitsPerPeriod: rateCard?.maxUnitsPerPeriod ?? null,
    validFrom: rateCard?.validFrom ?? null,
    validTo: rateCard?.validTo ?? null,
  });
  const { register, handleSubmit, formState, control, watch } = form;
  const e = formState.errors;
  const symbol = currencies.data?.find((c) => c.code === watch('currency'))?.symbol;
  const nullIfEmpty = { setValueAs: (v: string) => (v ? v : null) };

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (rateCard) await api.put(`/api/rate-cards/${rateCard.id}`, values);
      else await api.post('/api/rate-cards', values);
      await qc.invalidateQueries({ queryKey: ['client', clientId] });
      await qc.invalidateQueries({ queryKey: ['rate-cards'] });
      toast.success('Rate card saved');
      onDone();
    } catch (err) {
      applyServerErrors(form, err);
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Role" error={e.roleName?.message}>
          <Input {...register('roleName')} placeholder="Technical Lead" autoFocus />
        </Field>
        <Field label="Project (optional)" error={e.projectId?.message}>
          <Select {...register('projectId', nullIfEmpty)}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Service (SAC)" error={e.serviceId?.message}>
          <Select {...register('serviceId', nullIfEmpty)}>
            <option value="">—</option>
            {services.data?.items.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.sacCode ? `(${s.sacCode})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unit" error={e.unit?.message}>
            <Select {...register('unit')}>
              <option value="hour">Hour</option>
              <option value="day">Day</option>
              <option value="month">Month</option>
              <option value="fixed">Fixed fee (for a timeline)</option>
            </Select>
          </Field>
          <Field label="Currency" error={e.currency?.message}>
            <Select {...register('currency')}>
              {currencies.data?.map((c) => (
                <option key={c.code}>{c.code}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Rate" error={e.rateMinor?.message}>
          <Controller
            control={control}
            name="rateMinor"
            render={({ field }) => (
              <MoneyInput value={field.value} onChange={(v) => field.onChange(v ?? 0)} symbol={symbol} />
            )}
          />
        </Field>
        <Field label="Overtime rate" error={e.overtimeRateMinor?.message}>
          <Controller
            control={control}
            name="overtimeRateMinor"
            render={({ field }) => (
              <MoneyInput value={field.value} onChange={field.onChange} symbol={symbol} />
            )}
          />
        </Field>
        <Field
          label="Cap per period (units)"
          error={e.maxUnitsPerPeriod?.message}
          hint="Warns in the editor when exceeded."
        >
          <Input {...register('maxUnitsPerPeriod', nullIfEmpty)} inputMode="decimal" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valid from" error={e.validFrom?.message}>
            <Input type="date" {...register('validFrom', nullIfEmpty)} />
          </Field>
          <Field label="Valid to" error={e.validTo?.message}>
            <Input type="date" {...register('validTo', nullIfEmpty)} />
          </Field>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={formState.isSubmitting}>
          Save rate card
        </Button>
      </div>
    </form>
  );
}
