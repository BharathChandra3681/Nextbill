import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { taxSettingsSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCompany } from '@/lib/queries';
import type { Company } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/input';

export function TaxSettings() {
  const company = useCompany();
  if (!company.data) return null;
  return <TaxForm company={company.data} />;
}

function TaxForm({ company }: { company: Company }) {
  const qc = useQueryClient();
  const form = useZodForm(taxSettingsSchema, {
    foreignTaxMode: company.foreignTaxMode,
    defaultGstRate: company.defaultGstRate,
    roundOffEnabled: company.roundOffEnabled,
  });
  const { register, handleSubmit, formState } = form;
  const onSubmit = handleSubmit(async (v) => {
    try {
      await api.put('/api/settings/company/tax', v);
      await qc.invalidateQueries({ queryKey: ['company'] });
      toast.success('Tax settings saved');
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tax</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Invoices to foreign clients</legend>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                value="none"
                {...register('foreignTaxMode')}
                className="mt-1 accent-brand-600"
              />
              <span>
                <b>No GST</b> — "Export of services" (zero-rated). Use when you have an LUT.
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                value="igst"
                {...register('foreignTaxMode')}
                className="mt-1 accent-brand-600"
              />
              <span>
                <b>Charge IGST</b> at the full rate, also shown in INR (export with payment of tax).
              </span>
            </label>
            <p className="text-xs text-amber-700">
              Confirm with your CA which applies before issuing real export invoices.
            </p>
          </fieldset>
          <Field
            label="Default GST rate (%)"
            error={formState.errors.defaultGstRate?.message}
            className="max-w-40"
          >
            <Input {...register('defaultGstRate')} inputMode="decimal" />
          </Field>
          <Checkbox
            {...register('roundOffEnabled')}
            label='Round INR totals to the nearest rupee (with a visible "Round off" row)'
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={formState.isSubmitting}>
              Save
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
