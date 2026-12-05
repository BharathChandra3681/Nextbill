import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { currencySchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCurrencies } from '@/lib/queries';
import type { Currency } from '@/lib/types';
import { Badge, Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';

export function CurrencySettings() {
  const currencies = useCurrencies();
  const [editing, setEditing] = useState<Currency | 'new' | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Currencies</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
          <Plus /> Add currency
        </Button>
      </CardHeader>
      <Table>
        <THead>
          <tr>
            <TH>Code</TH>
            <TH>Symbol</TH>
            <TH>Name</TH>
            <TH>In words</TH>
            <TH>Last rate (₹)</TH>
            <TH />
          </tr>
        </THead>
        <TBody>
          {currencies.data?.map((c) => (
            <TR key={c.code}>
              <TD className="font-medium">
                {c.code} {!c.isActive && <Badge>off</Badge>}
              </TD>
              <TD>{c.symbol}</TD>
              <TD>{c.name}</TD>
              <TD className="text-slate-500">
                {c.wordsMajor} / {c.wordsMinor}
              </TD>
              <TD className="tabular-nums">{c.code === 'INR' ? '' : (c.lastExchangeRate ?? '—')}</TD>
              <TD className="text-right">
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setEditing(c)}
                  aria-label={`Edit ${c.code}`}
                >
                  <Pencil />
                </Button>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title={editing === 'new' ? 'Add currency' : 'Edit currency'}>
          {editing !== null && (
            <CurrencyForm currency={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function CurrencyForm({ currency, onDone }: { currency: Currency | null; onDone: () => void }) {
  const qc = useQueryClient();
  const form = useZodForm(currencySchema, {
    code: currency?.code ?? '',
    symbol: currency?.symbol ?? '',
    name: currency?.name ?? '',
    minorDigits: currency?.minorDigits ?? 2,
    wordsMajor: currency?.wordsMajor ?? '',
    wordsMinor: currency?.wordsMinor ?? '',
    isActive: currency?.isActive ?? true,
  });
  const { register, handleSubmit, formState } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (v) => {
    try {
      if (currency) await api.put(`/api/currencies/${currency.code}`, v);
      else await api.post('/api/currencies', v);
      await qc.invalidateQueries({ queryKey: ['currencies'] });
      toast.success('Currency saved');
      onDone();
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        <Field label="Code" error={e.code?.message}>
          <Input {...register('code')} disabled={Boolean(currency)} className="uppercase" maxLength={3} />
        </Field>
        <Field label="Symbol" error={e.symbol?.message}>
          <Input {...register('symbol')} />
        </Field>
        <Field label="Decimals" error={e.minorDigits?.message}>
          <Input type="number" min={0} max={3} {...register('minorDigits', { valueAsNumber: true })} />
        </Field>
      </div>
      <Field label="Name" error={e.name?.message}>
        <Input {...register('name')} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Words (major)" error={e.wordsMajor?.message} hint='e.g. "US Dollars"'>
          <Input {...register('wordsMajor')} />
        </Field>
        <Field label="Words (minor)" error={e.wordsMinor?.message} hint='e.g. "Cents"'>
          <Input {...register('wordsMinor')} />
        </Field>
      </div>
      <Checkbox {...register('isActive')} label="Active" />
      <div className="flex justify-end">
        <Button type="submit">Save</Button>
      </div>
    </form>
  );
}
