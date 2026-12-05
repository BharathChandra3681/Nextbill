import { useEffect } from 'react';
import { Controller } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { projectSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCurrencies } from '@/lib/queries';
import type { Project } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { MoneyInput } from '@/components/MoneyInput';

type ClientLookup = { id: string; displayName: string; defaultCurrency: string };

export function ProjectForm({
  project,
  clientId,
  onDone,
}: {
  project?: Project | null;
  clientId?: string;
  onDone: (p: Project) => void;
}) {
  const qc = useQueryClient();
  const currencies = useCurrencies();
  const clients = useQuery({
    queryKey: ['clients', 'lookup'],
    queryFn: () => api.get<ClientLookup[]>('/api/clients/lookup'),
  });
  const form = useZodForm(projectSchema, {
    clientId: project?.clientId ?? clientId ?? '',
    name: project?.name ?? '',
    code: project?.code ?? '',
    poNumber: project?.poNumber ?? '',
    startDate: project?.startDate ?? null,
    endDate: project?.endDate ?? null,
    status: project?.status ?? 'active',
    currency: project?.currency ?? 'INR',
    contractValueMinor: project?.contractValueMinor ?? null,
    notes: project?.notes ?? '',
  });
  const { register, handleSubmit, formState, control, setValue, watch } = form;
  const e = formState.errors;
  const currency = watch('currency');

  // A new project from a client's page takes the client's default currency.
  useEffect(() => {
    if (project || !clientId) return;
    const c = clients.data?.find((x) => x.id === clientId);
    if (c) setValue('currency', c.defaultCurrency);
  }, [clients.data, clientId, project, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      const saved = project
        ? await api.put<Project>(`/api/projects/${project.id}`, values)
        : await api.post<Project>('/api/projects', values);
      await qc.invalidateQueries({ queryKey: ['projects'] });
      await qc.invalidateQueries({ queryKey: ['client'] });
      await qc.invalidateQueries({ queryKey: ['project', saved.id] });
      toast.success('Project saved');
      onDone(saved);
    } catch (err) {
      applyServerErrors(form, err);
    }
  });

  const dateOpts = { setValueAs: (v: string) => (v ? v : null) };
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Client" error={e.clientId?.message} className="sm:col-span-2">
          <Select
            {...register('clientId', {
              onChange: (ev) => {
                const c = clients.data?.find((x) => x.id === ev.target.value);
                if (c && !project) setValue('currency', c.defaultCurrency);
              },
            })}
            disabled={Boolean(clientId) || Boolean(project)}
          >
            <option value="">Choose a client…</option>
            {clients.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Project name" error={e.name?.message}>
          <Input {...register('name')} autoFocus />
        </Field>
        <Field label="Code" error={e.code?.message}>
          <Input {...register('code')} />
        </Field>
        <Field label="PO number" error={e.poNumber?.message}>
          <Input {...register('poNumber')} />
        </Field>
        <Field label="Status" error={e.status?.message}>
          <Select {...register('status')}>
            <option value="active">Active</option>
            <option value="closed">Closed</option>
          </Select>
        </Field>
        <Field label="Start date" error={e.startDate?.message}>
          <Input type="date" {...register('startDate', dateOpts)} />
        </Field>
        <Field label="End date" error={e.endDate?.message}>
          <Input type="date" {...register('endDate', dateOpts)} />
        </Field>
        <Field label="Currency" error={e.currency?.message}>
          <Select {...register('currency')}>
            {currencies.data?.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Contract value (fixed price)" error={e.contractValueMinor?.message}>
          <Controller
            control={control}
            name="contractValueMinor"
            render={({ field }) => (
              <MoneyInput
                value={field.value}
                onChange={field.onChange}
                symbol={currencies.data?.find((c) => c.code === currency)?.symbol}
              />
            )}
          />
        </Field>
        <Field label="Notes" error={e.notes?.message} className="sm:col-span-2">
          <Textarea rows={2} {...register('notes')} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={formState.isSubmitting}>
          Save project
        </Button>
      </div>
    </form>
  );
}
