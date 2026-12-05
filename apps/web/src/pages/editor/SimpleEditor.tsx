import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatMoney, isExport, type CurrencyInfo, type LineResult } from '@billing/shared';
import { Autocomplete } from '@/components/paper/Autocomplete';
import { NewClientPopover } from '@/components/paper/blocks';
import { EditApiContext, type PaperEditApi } from '@/components/paper/edit-api';
import { isBlank } from '@/components/paper/convert';
import type { PaperContext, PaperDoc } from '@/components/paper/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { MoneyInput } from '@/components/MoneyInput';

const UNITS = [
  ['hour', 'hrs'],
  ['day', 'days'],
  ['month', 'month'],
  ['fixed', 'fixed'],
  ['item', 'item'],
] as const;

/**
 * Simple mode (screens under 768 px): the same draft as stacked sections — Client → Details → Lines → Notes.
 * It edits exactly the same state as the paper editor, so the PDF is identical either way.
 */
export function SimpleEditor({
  doc,
  ctx,
  edit,
  problems,
  lineResult,
  currency,
}: {
  doc: PaperDoc;
  ctx: PaperContext;
  edit: PaperEditApi;
  problems: Record<string, string>;
  lineResult: (key: string) => LineResult;
  currency: CurrencyInfo;
}) {
  const [adding, setAdding] = useState<string | null>(null);
  const m = (v: number) => formatMoney(v, currency);
  const t = ctx.totals;
  const lines = doc.lines;
  const input = 'h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm';

  return (
    <EditApiContext.Provider value={edit}>
      <div className="space-y-3 pb-28">
        <Card>
          <CardHeader>
            <CardTitle>Client</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="relative">
              <Autocomplete
                value={edit.clientQuery}
                onChange={edit.setClientQuery}
                options={edit.clientOptions}
                onPick={(o) => edit.pickClient(o.id)}
                placeholder="Client name"
                ariaLabel="Client name"
                className={input}
                problem={problems.client}
                footer={(close) => (
                  <button
                    type="button"
                    className="block w-full px-2.5 py-2 text-left font-medium text-indigo-700"
                    onClick={() => {
                      setAdding(edit.clientQuery.trim());
                      close();
                    }}
                  >
                    + Add "{edit.clientQuery.trim()}" as new client
                  </button>
                )}
              />
              {adding !== null && <NewClientPopover name={adding} onClose={() => setAdding(null)} />}
            </div>
            {ctx.client && (
              <p className="text-xs text-slate-500">
                {[
                  ctx.client.city,
                  ctx.client.stateName,
                  ctx.client.gstin
                    ? `GSTIN ${ctx.client.gstin}`
                    : ctx.client.kind === 'domestic'
                      ? 'Unregistered (B2C)'
                      : ctx.client.countryCode,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <Field label="Date" error={problems.issueDate}>
              <Input
                type="date"
                value={doc.issueDate ?? ''}
                onChange={(e) => edit.set('issueDate', e.target.value || null)}
              />
            </Field>
            {doc.docType !== 'credit_note' && (
              <Field label={doc.docType === 'quotation' ? 'Valid until' : 'Due date'}>
                <Input
                  type="date"
                  value={doc.dueDate ?? ''}
                  onChange={(e) => edit.set('dueDate', e.target.value || null)}
                />
              </Field>
            )}
            <Field label="Currency">
              <Select value={doc.currency} onChange={(e) => edit.setCurrency(e.target.value)}>
                {edit.currencies.map((c) => (
                  <option key={c.code}>{c.code}</option>
                ))}
              </Select>
            </Field>
            {doc.currency !== 'INR' && (
              <Field label={`₹ per 1 ${doc.currency}`} error={problems.exchangeRate}>
                <Input
                  inputMode="decimal"
                  value={doc.exchangeRate}
                  onChange={(e) => edit.set('exchangeRate', e.target.value.replace(/[^\d.]/g, ''))}
                  aria-label="Exchange rate"
                />
              </Field>
            )}
            <Field label="PO number">
              <Input value={doc.poNumber} onChange={(e) => edit.set('poNumber', e.target.value)} />
            </Field>
            {edit.projects.length > 0 && (
              <Field label="Project">
                <Select value={doc.projectId ?? ''} onChange={(e) => edit.setProject(e.target.value || null)}>
                  <option value="">—</option>
                  {edit.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Bank details on the invoice (optional)" className="col-span-2">
              <Select
                value={doc.bankAccountId ?? ''}
                onChange={(e) => edit.set('bankAccountId', e.target.value || null)}
              >
                <option value="">None — don't print bank details</option>
                {edit.banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </Select>
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lines</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {lines.map((l) => {
              const i = doc.lines.indexOf(l);
              return (
                <div
                  key={l.key}
                  className="space-y-2 rounded-md border border-slate-200 p-3"
                  data-testid="simple-line"
                >
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <Autocomplete
                        value={l.title}
                        onChange={(v) => edit.setLine(l.key, { title: v })}
                        options={edit.lineOptions}
                        onPick={(o) => edit.pickLineOption(l.key, o)}
                        placeholder="Describe the work…"
                        ariaLabel={`Line ${i + 1} description`}
                        className={input}
                        problem={problems[`lines.${i}.title`]}
                        showAllWhenEmpty={false}
                      />
                    </div>
                    {!isBlank(l) && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => edit.removeLine(l.key)}
                        aria-label={`Delete line ${i + 1}`}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Field label="Qty">
                      <Input
                        inputMode="decimal"
                        value={l.quantity}
                        onChange={(e) =>
                          edit.setLine(l.key, { quantity: e.target.value.replace(/[^\d.]/g, '') })
                        }
                        aria-label={`Line ${i + 1} quantity`}
                      />
                    </Field>
                    <Field label="Unit">
                      <Select value={l.unit} onChange={(e) => edit.setLine(l.key, { unit: e.target.value })}>
                        {UNITS.map(([v, label]) => (
                          <option key={v} value={v}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Rate">
                      <MoneyInput
                        value={l.rateMinor}
                        onChange={(v) => edit.setLine(l.key, { rateMinor: v ?? 0 })}
                        aria-label={`Line ${i + 1} rate`}
                      />
                    </Field>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <label className="flex items-center gap-1">
                      SAC
                      <input
                        className={`w-20 rounded border px-1 py-0.5 ${problems[`lines.${i}.sacCode`] ? 'border-red-400' : 'border-slate-300'}`}
                        value={l.sacCode}
                        onChange={(e) =>
                          edit.setLine(l.key, { sacCode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                        }
                        aria-label={`Line ${i + 1} SAC`}
                      />
                    </label>
                    <span className="text-sm font-semibold text-slate-800 tabular-nums">
                      {m(lineResult(l.key).amount)}
                    </span>
                  </div>
                </div>
              );
            })}
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                const inputs = document.querySelectorAll<HTMLInputElement>(
                  '[data-testid="simple-line"] input[role="combobox"]',
                );
                inputs[inputs.length - 1]?.focus();
              }}
            >
              <Plus /> Add line
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field label="Discount (before tax)">
              <MoneyInput
                value={doc.discountMinor}
                onChange={(v) => edit.set('discountMinor', v ?? 0)}
                aria-label="Discount"
              />
            </Field>
            <Field label="Notes">
              <Textarea rows={2} value={doc.notes} onChange={(e) => edit.set('notes', e.target.value)} />
            </Field>
            <Field label="Terms">
              <Textarea rows={3} value={doc.terms} onChange={(e) => edit.set('terms', e.target.value)} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums">{m(t.subtotal)}</span>
            </div>
            {t.discount > 0 && (
              <div className="flex justify-between">
                <span>Discount</span>
                <span className="tabular-nums">-{m(t.discount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>
                {ctx.taxMode === 'intra'
                  ? 'CGST + SGST'
                  : isExport(ctx.taxMode) && ctx.taxMode === 'export_none'
                    ? 'Export — no GST'
                    : 'IGST'}
              </span>
              <span className="tabular-nums">{m(t.cgst + t.sgst + t.igst)}</span>
            </div>
            {t.roundOff !== 0 && (
              <div className="flex justify-between">
                <span>Round off</span>
                <span className="tabular-nums">{m(t.roundOff)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold">
              <span>Total</span>
              <span className="tabular-nums" data-testid="simple-total">
                {m(t.total)}
              </span>
            </div>
            <p className="text-xs text-slate-500">{ctx.words}</p>
          </CardContent>
        </Card>
      </div>
    </EditApiContext.Provider>
  );
}
