import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { lookSettingsSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCompany } from '@/lib/queries';
import type { Company } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/input';

export function LookSettings() {
  const company = useCompany();
  if (!company.data) return null;
  return <LookForm company={company.data} />;
}

function LookForm({ company }: { company: Company }) {
  const qc = useQueryClient();
  const form = useZodForm(lookSettingsSchema, {
    accentColor: company.accentColor,
    showSacColumn: company.showSacColumn,
    logoSize: company.logoSize,
  });
  const { register, handleSubmit, formState, watch } = form;
  const onSubmit = handleSubmit(async (v) => {
    try {
      await api.put('/api/settings/company/look', v);
      await qc.invalidateQueries({ queryKey: ['company'] });
      toast.success('Invoice look saved');
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoice look</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Accent colour" error={formState.errors.accentColor?.message}>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={watch('accentColor')}
                onChange={(e) => form.setValue('accentColor', e.target.value)}
                className="h-9 w-12 rounded border"
                aria-label="Pick colour"
              />
              <Input {...register('accentColor')} className="w-32 font-mono" />
            </div>
          </Field>
          <Field label="Logo size">
            <Select {...register('logoSize')} className="w-40">
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
            </Select>
          </Field>
          <Checkbox {...register('showSacColumn')} label="Show the SAC column in the line items" />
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
