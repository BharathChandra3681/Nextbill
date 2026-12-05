import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  DOC_LABELS,
  formatDocNumber,
  fyForDate,
  NUMBER_FORMAT_DEFAULTS,
  validateNumberFormat,
} from '@billing/shared';
import { api, ApiError } from '@/lib/api';
import { errorText } from '@/lib/form';
import { useCompany } from '@/lib/queries';
import { todayIso } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';

const KEYS = Object.keys(NUMBER_FORMAT_DEFAULTS) as Array<keyof typeof NUMBER_FORMAT_DEFAULTS>;

export function NumberingSettings() {
  const company = useCompany();
  if (!company.data) return null;
  return <NumberingForm formats={company.data.numberFormats} />;
}

function NumberingForm({ formats: initial }: { formats: Record<string, string> }) {
  const qc = useQueryClient();
  const [formats, setFormats] = useState<Record<string, string>>({ ...initial });
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const fy = fyForDate(todayIso());
  const save = async () => {
    try {
      await api.put('/api/settings/company/numbering', { formats });
      await qc.invalidateQueries({ queryKey: ['company'] });
      setServerErrors({});
      toast.success('Numbering saved');
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setServerErrors(
          Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k.replace('formats.', ''), v])),
        );
      }
      toast.error(errorText(err));
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Document numbering</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-slate-500">
          Tokens: <code>{'{FY}'}</code> = financial year ({fy}), <code>{'{SEQ:4}'}</code> = sequence padded to
          4 digits. Numbers are assigned only when a document is issued, restart at 1 every April, and must
          fit GST's 16-character limit (letters, digits, / and -).
        </p>
        {KEYS.map((k) => {
          const err = validateNumberFormat(formats[k] ?? '') ?? serverErrors[k];
          return (
            <div key={k} className="grid items-start gap-2 sm:grid-cols-[10rem_1fr_10rem]">
              <span className="pt-2 text-sm font-medium">{DOC_LABELS[k]}</span>
              <Field error={err ?? undefined}>
                <Input
                  value={formats[k] ?? ''}
                  onChange={(e) => setFormats({ ...formats, [k]: e.target.value })}
                  aria-label={`${DOC_LABELS[k]} format`}
                />
              </Field>
              <span className="pt-2 font-mono text-sm text-slate-600">
                {!err && formats[k] ? formatDocNumber(formats[k]!, fy, 1) : ''}
              </span>
            </div>
          );
        })}
        <div className="flex justify-end">
          <Button onClick={save}>Save numbering</Button>
        </div>
      </CardContent>
    </Card>
  );
}
