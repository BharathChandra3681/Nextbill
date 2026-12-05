import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatQty, hundredths, parseTimesheet, timesheetTotal } from '@billing/shared';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import type { PaperLine, TimesheetRow } from './types';

/** Day-wise hours for a line: type them in or paste rows from Excel / CSV (date, hours, note). */
export function TimesheetDialog({
  line,
  open,
  onOpenChange,
  onSave,
}: {
  line: PaperLine;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (rows: TimesheetRow[], quantity?: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Timesheet — ${line.title || 'line'}${line.resourceName ? ` (${line.resourceName})` : ''}`}
        description="Printed as “Annexure A — Timesheet”. The total must equal the line quantity before the invoice can be issued."
        className="max-w-2xl"
      >
        {open && (
          <TimesheetEditor
            line={line}
            onCancel={() => onOpenChange(false)}
            onSave={(r, q) => {
              onSave(r, q);
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TimesheetEditor({
  line,
  onCancel,
  onSave,
}: {
  line: PaperLine;
  onCancel: () => void;
  onSave: (rows: TimesheetRow[], quantity?: string) => void;
}) {
  const [rows, setRows] = useState<TimesheetRow[]>(line.timesheet.length ? line.timesheet : []);
  const [paste, setPaste] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const total = timesheetTotal(rows.map((r) => r.hours));
  const qty = hundredths(line.quantity || '0');
  const totalStr = formatQty(String(total / 100));

  const importPaste = () => {
    const r = parseTimesheet(paste);
    setErrors(r.errors);
    if (r.rows.length) {
      const byDate = new Map(rows.map((x) => [x.workDate, x]));
      for (const x of r.rows) byDate.set(x.workDate, x);
      setRows([...byDate.values()].sort((a, b) => a.workDate.localeCompare(b.workDate)));
      setPaste('');
    }
  };
  const set = (i: number, patch: Partial<TimesheetRow>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => {
    const last = rows[rows.length - 1]?.workDate ?? line.periodStart ?? new Date().toISOString().slice(0, 10);
    const d = new Date(`${last}T00:00:00Z`);
    if (rows.length) d.setUTCDate(d.getUTCDate() + 1);
    setRows([...rows, { workDate: d.toISOString().slice(0, 10), hours: '8', note: null }]);
  };

  return (
    <div className="space-y-3">
      <div>
        <Textarea
          rows={3}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder={'Paste rows from Excel or CSV: date, hours, note\n2026-11-02\t8\tSprint planning'}
          className="font-mono text-xs"
          aria-label="Paste timesheet rows"
        />
        <div className="mt-1 flex items-center justify-between">
          <span className="text-xs text-red-600">{errors.slice(0, 3).join(' · ')}</span>
          <Button size="sm" variant="outline" onClick={importPaste} disabled={!paste.trim()}>
            Add pasted rows
          </Button>
        </div>
      </div>
      <div className="max-h-80 overflow-y-auto rounded-md border border-slate-200">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-2 py-1.5">Date</th>
              <th className="px-2 py-1.5">Hours</th>
              <th className="px-2 py-1.5">Note</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="px-2 py-1">
                  <Input
                    type="date"
                    value={r.workDate}
                    onChange={(e) => set(i, { workDate: e.target.value })}
                    className="h-8"
                    aria-label={`Row ${i + 1} date`}
                  />
                </td>
                <td className="w-24 px-2 py-1">
                  <Input
                    value={r.hours}
                    onChange={(e) => set(i, { hours: e.target.value.replace(/[^\d.]/g, '') })}
                    className="h-8 text-right"
                    inputMode="decimal"
                    aria-label={`Row ${i + 1} hours`}
                  />
                </td>
                <td className="px-2 py-1">
                  <Input
                    value={r.note ?? ''}
                    onChange={(e) => set(i, { note: e.target.value || null })}
                    className="h-8"
                    aria-label={`Row ${i + 1} note`}
                  />
                </td>
                <td className="px-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    aria-label={`Remove row ${i + 1}`}
                  >
                    <Trash2 />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-center text-sm text-slate-500">No days yet.</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button size="sm" variant="outline" onClick={addRow}>
          <Plus /> Add day
        </Button>
        <span className={total === qty ? 'text-emerald-700' : 'text-amber-700'}>
          {rows.length} days · <b>{totalStr} h</b>{' '}
          {total === qty
            ? '— matches the line quantity'
            : `— line quantity is ${formatQty(line.quantity || '0')}`}
        </span>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        {total !== qty && rows.length > 0 && (
          <Button variant="outline" onClick={() => onSave(rows, String(total / 100))}>
            Save and set quantity to {totalStr}
          </Button>
        )}
        <Button onClick={() => onSave(rows)}>Save timesheet</Button>
      </DialogFooter>
    </div>
  );
}
