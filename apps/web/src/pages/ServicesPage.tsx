import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { LINE_KINDS, serviceSchema, UNITS } from '@billing/shared';
import { api } from '@/lib/api';
import { downloadCsv, useListState, type Paged } from '@/lib/list';
import { fmt } from '@/lib/money';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCurrencies } from '@/lib/queries';
import type { Service } from '@/lib/types';
import { Badge, Card, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ListToolbar } from '@/components/ListToolbar';
import { MoneyInput } from '@/components/MoneyInput';

const KIND_LABEL: Record<string, string> = {
  service: 'Service',
  staff_aug: 'Staff',
  milestone: 'Milestone',
  reimbursement: 'Reimbursement',
};

export default function ServicesPage() {
  const list = useListState();
  const [editing, setEditing] = useState<Service | 'new' | null>(null);
  const { data } = useQuery({
    queryKey: ['services', list.query],
    queryFn: () => api.get<Paged<Service>>(`/api/services${list.query}`),
  });
  return (
    <>
      <PageHeader
        title="Services"
        description="What you bill for, with SAC codes and GST rates. The CA should confirm SAC codes before real invoices."
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus /> New service
          </Button>
        }
      />
      <Card>
        <ListToolbar
          q={list.params.q}
          onSearch={(q) => list.set({ q })}
          placeholder="Search name, SAC…"
          onExport={() => downloadCsv('/api/services', list.params, 'services.csv')}
        >
          <Select
            className="w-32"
            value={list.params.status ?? ''}
            onChange={(e) => list.set({ status: e.target.value })}
            aria-label="Status"
          >
            <option value="">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </Select>
        </ListToolbar>
        <Table>
          <THead>
            <tr>
              <TH>Service</TH>
              <TH>SAC</TH>
              <TH className="text-right">GST</TH>
              <TH>Unit</TH>
              <TH>Line kind</TH>
              <TH className="text-right">Default rate</TH>
              <TH />
            </tr>
          </THead>
          <TBody>
            {data?.items.map((s) => (
              <TR key={s.id}>
                <TD>
                  <div className="font-medium">{s.name}</div>
                  {s.category && <div className="text-xs text-slate-500">{s.category}</div>}
                </TD>
                <TD className="font-mono text-xs">{s.sacCode ?? '—'}</TD>
                <TD className="text-right">{Number(s.gstRate)}%</TD>
                <TD>{s.defaultUnit}</TD>
                <TD>
                  <Badge>{KIND_LABEL[s.lineKind]}</Badge>
                  {!s.isActive && <Badge className="ml-1">archived</Badge>}
                </TD>
                <TD className="text-right tabular-nums">{fmt(s.defaultRateMinor, s.defaultCurrency)}</TD>
                <TD className="text-right">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setEditing(s)}
                    aria-label={`Edit ${s.name}`}
                  >
                    <Pencil />
                  </Button>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title={editing === 'new' ? 'New service' : 'Edit service'} className="max-w-xl">
          {editing !== null && (
            <ServiceForm service={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ServiceForm({ service, onDone }: { service: Service | null; onDone: () => void }) {
  const qc = useQueryClient();
  const currencies = useCurrencies();
  const form = useZodForm(serviceSchema, {
    name: service?.name ?? '',
    description: service?.description ?? '',
    sacCode: service?.sacCode ?? '',
    gstRate: service?.gstRate ?? '18.00',
    defaultUnit: service?.defaultUnit ?? 'hour',
    defaultRateMinor: service?.defaultRateMinor ?? null,
    defaultCurrency: service?.defaultCurrency ?? 'INR',
    category: service?.category ?? '',
    lineKind: service?.lineKind ?? 'service',
    isActive: service?.isActive ?? true,
    sortOrder: service?.sortOrder ?? 100,
  });
  const { register, handleSubmit, formState, control } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (values) => {
    try {
      if (service) await api.put(`/api/services/${service.id}`, values);
      else await api.post('/api/services', values);
      await qc.invalidateQueries({ queryKey: ['services'] });
      toast.success('Service saved');
      onDone();
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field label="Name" error={e.name?.message}>
        <Input {...register('name')} autoFocus />
      </Field>
      <Field label="Description (optional, printed under the title)" error={e.description?.message}>
        <Textarea rows={2} {...register('description')} />
      </Field>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="SAC code" error={e.sacCode?.message}>
          <Input {...register('sacCode')} inputMode="numeric" maxLength={6} />
        </Field>
        <Field label="GST %" error={e.gstRate?.message}>
          <Input {...register('gstRate')} inputMode="decimal" />
        </Field>
        <Field label="Unit" error={e.defaultUnit?.message}>
          <Select {...register('defaultUnit')}>
            {UNITS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </Select>
        </Field>
        <Field label="Line kind" error={e.lineKind?.message}>
          <Select {...register('lineKind')}>
            {LINE_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency" error={e.defaultCurrency?.message}>
          <Select {...register('defaultCurrency')}>
            {currencies.data?.map((c) => (
              <option key={c.code}>{c.code}</option>
            ))}
          </Select>
        </Field>
        <Field label="Default rate" error={e.defaultRateMinor?.message}>
          <Controller
            control={control}
            name="defaultRateMinor"
            render={({ field }) => <MoneyInput value={field.value} onChange={field.onChange} />}
          />
        </Field>
        <Field label="Category" error={e.category?.message}>
          <Input {...register('category')} />
        </Field>
        <Field label="Sort order" error={e.sortOrder?.message}>
          <Input type="number" {...register('sortOrder', { valueAsNumber: true })} />
        </Field>
      </div>
      <Checkbox {...register('isActive')} label="Active" />
      <div className="flex justify-end">
        <Button type="submit" disabled={formState.isSubmitting}>
          Save service
        </Button>
      </div>
    </form>
  );
}
