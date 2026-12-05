import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { companyDefaultsSchema } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, useZodForm } from '@/lib/form';
import { useCompany } from '@/lib/queries';
import type { Company } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/input';
import { CompanyProfileForm, ImageUpload } from '@/components/forms/CompanyProfileForm';

export function CompanySettings() {
  const company = useCompany();
  if (!company.data) return null;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Company profile (letterhead)</CardTitle>
        </CardHeader>
        <CardContent>
          <CompanyProfileForm company={company.data} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Logo and signature</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-8">
          <div>
            <div className="mb-2 text-sm font-medium">Logo</div>
            <ImageUpload kind="logo" present={company.data.hasLogo} />
          </div>
          <div>
            <div className="mb-2 text-sm font-medium">Signature</div>
            <ImageUpload kind="signature" present={company.data.hasSignature} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Invoice defaults</CardTitle>
        </CardHeader>
        <CardContent>
          <DefaultsForm company={company.data} />
        </CardContent>
      </Card>
    </div>
  );
}

function DefaultsForm({ company }: { company: Company }) {
  const qc = useQueryClient();
  const form = useZodForm(companyDefaultsSchema, {
    defaultTerms: company.defaultTerms ?? '',
    defaultNotes: company.defaultNotes ?? '',
    defaultPaymentTermsDays: company.defaultPaymentTermsDays,
  });
  const { register, handleSubmit, formState } = form;
  const onSubmit = handleSubmit(async (v) => {
    try {
      await api.put('/api/settings/company/defaults', v);
      await qc.invalidateQueries({ queryKey: ['company'] });
      toast.success('Defaults saved');
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field
        label="Payment terms (days)"
        error={formState.errors.defaultPaymentTermsDays?.message}
        className="max-w-48"
      >
        <Input type="number" min={0} {...register('defaultPaymentTermsDays', { valueAsNumber: true })} />
      </Field>
      <Field label="Default notes (printed on every document, editable per document)">
        <Textarea rows={3} {...register('defaultNotes')} />
      </Field>
      <Field label="Default terms">
        <Textarea rows={4} {...register('defaultTerms')} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" disabled={formState.isSubmitting}>
          Save defaults
        </Button>
      </div>
    </form>
  );
}
