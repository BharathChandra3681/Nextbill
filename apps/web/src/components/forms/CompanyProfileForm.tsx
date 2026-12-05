import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { companyProfileSchema, GST_STATES, validateGstin } from '@billing/shared';
import { api } from '@/lib/api';
import { applyServerErrors, errorText, useZodForm } from '@/lib/form';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import type { Company } from '@/lib/types';

export function CompanyProfileForm({
  company,
  onSaved,
  submitLabel = 'Save',
}: {
  company: Company | null;
  onSaved?: () => void;
  submitLabel?: string;
}) {
  const qc = useQueryClient();
  const form = useZodForm(companyProfileSchema, {
    legalName: company?.legalName ?? '',
    tradeName: company?.tradeName ?? '',
    cin: company?.cin ?? '',
    gstin: company?.gstin ?? '',
    pan: company?.pan ?? '',
    addressLine1: company?.addressLine1 ?? '',
    addressLine2: company?.addressLine2 ?? '',
    city: company?.city ?? '',
    stateCode: company?.stateCode ?? '',
    pincode: company?.pincode ?? '',
    email: company?.email ?? '',
    phone: company?.phone ?? '',
    website: company?.website ?? '',
  });
  const { register, handleSubmit, formState, watch, setValue } = form;
  const e = formState.errors;
  const gstin = watch('gstin');

  // GSTIN → state code and PAN auto-fill.
  useEffect(() => {
    if (!gstin) return;
    const r = validateGstin(gstin);
    if (r.valid) {
      setValue('stateCode', r.stateCode, { shouldValidate: true });
      setValue('pan', r.pan);
    }
  }, [gstin, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await api.put('/api/settings/company/profile', values);
      await qc.invalidateQueries({ queryKey: ['company'] });
      toast.success('Company profile saved');
      onSaved?.();
    } catch (err) {
      applyServerErrors(form, err);
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Legal name" error={e.legalName?.message}>
          <Input {...register('legalName')} placeholder="Ziensys Technologies Pvt Ltd" />
        </Field>
        <Field label="Trade name (optional)" error={e.tradeName?.message}>
          <Input {...register('tradeName')} />
        </Field>
        <Field
          label="CIN"
          error={e.cin?.message}
          hint="Printed on the letterhead (Companies Act)."
          className="sm:col-span-2"
        >
          <Input {...register('cin')} className="uppercase" maxLength={21} />
        </Field>
        <Field label="GSTIN" error={e.gstin?.message} hint="State and PAN fill in from the GSTIN.">
          <Input {...register('gstin')} className="uppercase" maxLength={15} />
        </Field>
        <Field label="PAN" error={e.pan?.message}>
          <Input {...register('pan')} className="uppercase" maxLength={10} />
        </Field>
        <Field label="Address line 1" error={e.addressLine1?.message} className="sm:col-span-2">
          <Input {...register('addressLine1')} />
        </Field>
        <Field label="Address line 2" error={e.addressLine2?.message} className="sm:col-span-2">
          <Input {...register('addressLine2')} />
        </Field>
        <Field label="City" error={e.city?.message}>
          <Input {...register('city')} />
        </Field>
        <Field label="PIN code" error={e.pincode?.message}>
          <Input {...register('pincode')} inputMode="numeric" maxLength={6} />
        </Field>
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
        <Field label="Email" error={e.email?.message}>
          <Input type="email" {...register('email')} />
        </Field>
        <Field label="Phone" error={e.phone?.message}>
          <Input {...register('phone')} />
        </Field>
        <Field label="Website" error={e.website?.message}>
          <Input {...register('website')} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function ImageUpload({ kind, present }: { kind: 'logo' | 'signature'; present: boolean }) {
  const qc = useQueryClient();
  const ref = useRef<HTMLInputElement>(null);
  const [v, setV] = useState(0);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    if (file.size > 1024 * 1024) return toast.error('The image must be at most 1 MB');
    const fd = new FormData();
    fd.append('file', file);
    setBusy(true);
    try {
      await api.post(`/api/files/${kind}`, fd);
      setV((x) => x + 1);
      await qc.invalidateQueries({ queryKey: ['company'] });
      toast.success(`${kind === 'logo' ? 'Logo' : 'Signature'} uploaded`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await api.del(`/api/files/${kind}`);
    await qc.invalidateQueries({ queryKey: ['company'] });
  };

  return (
    <div className="flex items-center gap-4">
      <div className="flex h-20 w-40 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50">
        {present ? (
          <img src={`/api/files/${kind}?v=${v}`} alt={kind} className="max-h-18 max-w-36 object-contain" />
        ) : (
          <span className="text-xs text-slate-400">No {kind}</span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <input
          ref={ref}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = '';
          }}
        />
        <Button variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()}>
          {busy ? 'Uploading…' : present ? 'Replace' : 'Upload'}
        </Button>
        {present && (
          <Button variant="ghost" size="sm" onClick={remove}>
            Remove
          </Button>
        )}
        <span className="text-xs text-slate-500">PNG or JPEG, max 1 MB</span>
      </div>
    </div>
  );
}
