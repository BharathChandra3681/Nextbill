import { useContext, useState, type CSSProperties } from 'react';
import { TimesheetDialog } from './TimesheetDialog';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, X } from 'lucide-react';
import {
  formatMoney,
  formatQty,
  isFixedStaffLine,
  periodLength,
  timesheetTotal,
  type CurrencyInfo,
  type LineResult,
} from '@billing/shared';
import { Autocomplete } from './Autocomplete';
import { useEditApi } from './edit-api';
import { PArea, PDate, PMoney, PQty, PSelect, PText, ProblemsContext, useEditable } from './fields';
import { formatPeriod, overtimeLine } from './format';
import type { PaperLine } from './types';

const UNIT_OPTIONS = [
  { value: 'hour', label: 'hrs' },
  { value: 'day', label: 'days' },
  { value: 'month', label: 'month' },
  { value: 'fixed', label: 'fixed' },
  { value: 'item', label: 'item' },
];
const STAFF_BILLING_OPTIONS = [
  { value: 'time', label: 'By time (hrs / days / months)' },
  { value: 'fixed', label: 'Fixed fee for a timeline' },
];
/** Switching a staff line to a fixed fee: one unit for the whole timeline, no overtime, leave or timesheet. */
const FIXED_STAFF_PATCH: Partial<PaperLine> = {
  unit: 'fixed',
  quantity: '1',
  otQuantity: '',
  otRateMinor: null,
  deductionQuantity: '',
  deductionNote: '',
  timesheet: [],
};
const KIND_OPTIONS = [
  { value: 'service', label: 'Service' },
  { value: 'staff_aug', label: 'Staff' },
  { value: 'milestone', label: 'Milestone' },
  { value: 'reimbursement', label: 'Reimbursement' },
];

export function LineRow({
  line,
  index,
  result,
  currency,
  showSac,
  isLast,
  measureRef,
}: {
  line: PaperLine;
  index: number;
  result: LineResult;
  currency: CurrencyInfo;
  showSac: boolean;
  isLast: boolean;
  measureRef: (el: HTMLElement | null) => void;
}) {
  const editable = useEditable();
  const api = useEditApi();
  const canEdit = editable && Boolean(api);
  const sortable = useSortable({ id: line.key, disabled: !canEdit || isLast });
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const p = (field: string) => `lines.${index}.${field}`;
  const problems = useContext(ProblemsContext);
  const problemFor = (field: string) => problems[field];
  const set = canEdit ? (patch: Partial<PaperLine>) => api!.setLine(line.key, patch) : undefined;
  const reg = (field: string) => (el: HTMLElement | null) => api?.registerField(line.key, field, el);

  const style: CSSProperties = canEdit
    ? { transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition }
    : {};
  const ref = (el: HTMLElement | null) => {
    measureRef(el);
    if (canEdit) sortable.setNodeRef(el);
  };

  const period = formatPeriod(line.periodStart, line.periodEnd);
  const fixedStaff = isFixedStaffLine(line);
  const timelineLength = fixedStaff ? periodLength(line.periodStart, line.periodEnd) : null;
  const ot = overtimeLine(line, currency);
  const hints = canEdit ? api!.lineHints(line) : [];
  const blankNext = canEdit && isLast;

  const titleText =
    line.lineKind === 'staff_aug' && line.resourceName && !canEdit
      ? `${line.title} (${line.resourceName})`
      : line.title;

  return (
    <div ref={ref} style={style} className="paper-row" data-block={line.key} data-line-index={index}>
      {canEdit && !blankNext && (
        <div className="paper-row-tools left">
          <span
            className="paper-handle"
            {...sortable.attributes}
            {...sortable.listeners}
            aria-label="Drag to reorder"
            title="Drag to reorder"
          >
            <GripVertical size={12} />
          </span>
          <select
            className="paper-chip"
            value={line.lineKind}
            tabIndex={-1}
            aria-label="Line kind"
            onChange={(e) => {
              const k = e.target.value as PaperLine['lineKind'];
              set!({
                lineKind: k,
                isTaxable: k === 'reimbursement' ? false : true,
                ...(k === 'reimbursement' ? { gstRate: '0.00', sacCode: '' } : {}),
              });
            }}
          >
            {KIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {canEdit && !blankNext && (
        <div className="paper-row-tools right">
          <button
            type="button"
            className="paper-icon-btn"
            tabIndex={-1}
            onClick={() => api!.removeLine(line.key)}
            aria-label={`Delete line ${index + 1}`}
            title="Delete line"
          >
            <X size={11} />
          </button>
        </div>
      )}

      <div className="paper-num muted">{blankNext ? '' : index + 1}</div>

      <div>
        {canEdit ? (
          <Autocomplete
            value={line.title}
            onChange={(v) => set!({ title: v })}
            options={api!.lineOptions}
            onPick={(o) => api!.pickLineOption(line.key, o)}
            placeholder={blankNext ? 'Describe the work… (or pick a service)' : 'Describe the work…'}
            className="paper-line-title"
            problem={p('title')}
            ariaLabel={`Line ${index + 1} description`}
            bindEl={reg('title')}
            dataField={p('title')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.shiftKey) {
                e.preventDefault();
                setDetailsOpen(true);
                setTimeout(
                  () =>
                    document.querySelector<HTMLTextAreaElement>(`[data-field="${p('details')}"]`)?.focus(),
                  0,
                );
              }
            }}
          />
        ) : (
          <span className="pf paper-line-title">{titleText}</span>
        )}

        {(line.details || detailsOpen) && (
          <PArea
            value={line.details}
            onChange={set ? (v) => set({ details: v }) : undefined}
            placeholder="Details…"
            className="paper-line-sub"
            dataField={p('details')}
            onKeyDown={(e) => {
              if (e.key === 'Escape') (e.target as HTMLElement).blur();
            }}
          />
        )}

        {/* Kind-specific second/third lines */}
        {line.lineKind === 'staff_aug' && canEdit && (
          <div className="paper-kind-fields">
            <label>
              Resource{' '}
              <PText
                value={line.resourceName}
                onChange={(v) => set!({ resourceName: v })}
                placeholder="Name"
                className="inline"
                style={{ width: '28mm' }}
                tabIndex={-1}
              />
            </label>
            <label>
              Billing{' '}
              <PSelect
                value={fixedStaff ? 'fixed' : 'time'}
                onChange={(v) => set!(v === 'fixed' ? FIXED_STAFF_PATCH : { unit: 'hour' })}
                options={STAFF_BILLING_OPTIONS}
                className="inline"
                tabIndex={-1}
                aria-label="Staff billing"
              />
            </label>
            <label
              data-field={p('period')}
              title={problemFor(p('period'))}
              style={problemFor(p('period')) ? { background: '#fee2e2', color: '#b91c1c' } : undefined}
            >
              {fixedStaff ? 'Timeline' : 'Period'}{' '}
              <PDate
                value={line.periodStart}
                onChange={(v) => set!({ periodStart: v })}
                aria-label={fixedStaff ? 'Timeline start' : 'Period start'}
                tabIndex={-1}
              />
              –
              <PDate
                value={line.periodEnd}
                onChange={(v) => set!({ periodEnd: v })}
                aria-label={fixedStaff ? 'Timeline end' : 'Period end'}
                tabIndex={-1}
              />
              {timelineLength && <span className="muted"> ({timelineLength})</span>}
            </label>
            {!fixedStaff && (
              <>
                <label>
                  OT{' '}
                  <PQty
                    value={line.otQuantity}
                    onChange={(v) => set!({ otQuantity: v })}
                    placeholder="0"
                    className="inline"
                    style={{ width: '9mm' }}
                    tabIndex={-1}
                    aria-label="Overtime quantity"
                  />{' '}
                  ×
                  <PMoney
                    value={line.otRateMinor}
                    onChange={(v) => set!({ otRateMinor: v })}
                    currency={currency}
                    showSymbol={false}
                    placeholder="rate"
                    className="inline"
                    style={{ width: '14mm' }}
                    tabIndex={-1}
                    aria-label="Overtime rate"
                  />
                </label>
                <button
                  type="button"
                  className="paper-chip"
                  tabIndex={-1}
                  onClick={() => setSheetOpen(true)}
                  data-field={p('timesheet')}
                  title={problemFor(p('timesheet'))}
                  style={problemFor(p('timesheet')) ? { background: '#fee2e2', color: '#b91c1c' } : undefined}
                >
                  {line.timesheet.length
                    ? `Timesheet: ${line.timesheet.length} days · ${formatQty(String(timesheetTotal(line.timesheet.map((t) => t.hours)) / 100))} h`
                    : '+ Timesheet'}
                </button>
                <TimesheetDialog
                  line={line}
                  open={sheetOpen}
                  onOpenChange={setSheetOpen}
                  onSave={(rows, quantity) => set!({ timesheet: rows, ...(quantity ? { quantity } : {}) })}
                />
                <label>
                  Less{' '}
                  <PQty
                    value={line.deductionQuantity}
                    onChange={(v) => set!({ deductionQuantity: v })}
                    placeholder="0"
                    className="inline"
                    style={{ width: '9mm' }}
                    tabIndex={-1}
                    aria-label="Deduction quantity"
                  />
                  <PText
                    value={line.deductionNote}
                    onChange={(v) => set!({ deductionNote: v })}
                    placeholder="e.g. Leave"
                    className="inline"
                    style={{ width: '18mm' }}
                    tabIndex={-1}
                    aria-label="Deduction note"
                  />
                </label>
              </>
            )}
          </div>
        )}
        {line.lineKind === 'staff_aug' && !canEdit && fixedStaff && period && (
          <div className="paper-line-sub">
            Timeline: {period}
            {timelineLength ? ` (${timelineLength})` : ''} · Fixed fee
          </div>
        )}
        {line.lineKind === 'staff_aug' && !canEdit && !fixedStaff && (
          <>
            {period && <div className="paper-line-sub">{period}</div>}
            {ot && <div className="paper-line-sub">{ot}</div>}
          </>
        )}
        {line.lineKind === 'milestone' && canEdit && (
          <div className="paper-kind-fields">
            <label>
              Milestone
              <PSelect
                value={line.milestoneId ?? ''}
                onChange={(v) => {
                  const m = api!.milestones.find((x) => x.id === v);
                  set!(
                    m
                      ? {
                          milestoneId: m.id,
                          title: m.label,
                          quantity: '1',
                          unit: 'fixed',
                          rateMinor: m.amountMinor ?? line.rateMinor,
                        }
                      : { milestoneId: null },
                  );
                }}
                options={api!.milestones
                  .filter((m) => m.status === 'pending' || m.id === line.milestoneId)
                  .map((m) => ({ value: m.id, label: m.name }))}
                placeholder={api!.milestones.length ? 'Pick a milestone…' : 'Pick a project with milestones'}
                className="inline"
                tabIndex={-1}
                aria-label="Milestone"
              />
            </label>
          </div>
        )}
        {(line.lineKind === 'service' || line.lineKind === 'reimbursement') && canEdit && !blankNext && (
          <div
            className={`paper-kind-fields${line.periodStart || line.periodEnd || line.lineKind === 'reimbursement' ? '' : ' optional'}`}
          >
            <label>
              Period{' '}
              <PDate
                value={line.periodStart}
                onChange={(v) => set!({ periodStart: v })}
                aria-label="Period start"
                tabIndex={-1}
              />
              –
              <PDate
                value={line.periodEnd}
                onChange={(v) => set!({ periodEnd: v })}
                aria-label="Period end"
                tabIndex={-1}
              />
            </label>
            {line.lineKind === 'reimbursement' && (
              <label>
                <input
                  type="checkbox"
                  checked={line.isTaxable}
                  tabIndex={-1}
                  onChange={(e) =>
                    set!({ isTaxable: e.target.checked, gstRate: e.target.checked ? '18.00' : '0.00' })
                  }
                />
                Taxable (GST)
              </label>
            )}
            {line.lineKind !== 'reimbursement' || line.isTaxable ? (
              <label>
                GST{' '}
                <PText
                  value={line.gstRate}
                  onChange={(v) => set!({ gstRate: v.replace(/[^\d.]/g, '') })}
                  className="inline"
                  style={{ width: '9mm' }}
                  tabIndex={-1}
                  aria-label="GST rate"
                />
                %
              </label>
            ) : null}
          </div>
        )}
        {(line.lineKind === 'service' ||
          line.lineKind === 'reimbursement' ||
          line.lineKind === 'milestone') &&
          !canEdit &&
          period && <div className="paper-line-sub">{period}</div>}
        {hints.map((h) => (
          <div key={h} className="paper-hint">
            {h}
          </div>
        ))}
      </div>

      {showSac && (
        <PText
          value={line.sacCode}
          onChange={set && ((v) => set({ sacCode: v.replace(/\D/g, '').slice(0, 6) }))}
          placeholder={blankNext ? '' : 'SAC'}
          problem={p('sacCode')}
          tabIndex={-1}
          aria-label={`Line ${index + 1} SAC`}
          className="num"
          dataField={p('sacCode')}
        />
      )}
      <PQty
        value={line.quantity}
        onChange={set && ((v) => set({ quantity: v }))}
        placeholder={blankNext ? '' : '0'}
        aria-label={`Line ${index + 1} quantity`}
        bindEl={reg('qty')}
        dataField={p('quantity')}
      />
      <PSelect
        value={line.unit}
        onChange={
          set &&
          ((v) =>
            // A staff line set to "fixed" here becomes a fixed-fee line (no hidden overtime/leave left over).
            set(
              line.lineKind === 'staff_aug' && v === 'fixed'
                ? { ...FIXED_STAFF_PATCH, quantity: line.quantity || '1' }
                : { unit: v },
            ))
        }
        options={UNIT_OPTIONS}
        tabIndex={-1}
        aria-label={`Line ${index + 1} unit`}
        className={blankNext ? 'muted' : ''}
      />
      <PMoney
        value={line.rateMinor}
        onChange={set && ((v) => set({ rateMinor: v ?? 0 }))}
        currency={currency}
        showSymbol={false}
        hideZero={blankNext}
        placeholder={blankNext ? '' : '0.00'}
        aria-label={`Line ${index + 1} rate`}
        bindEl={reg('rate')}
        dataField={p('rateMinor')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && canEdit) {
            e.preventDefault();
            api!.nextRow(line.key);
          }
        }}
      />
      <span className="pf num paper-calc">
        {blankNext ? '' : formatMoney(result.amount, currency, { symbol: false })}
      </span>
    </div>
  );
}

export function TableHead({
  showSac,
  measureRef,
}: {
  showSac: boolean;
  measureRef?: (el: HTMLElement | null) => void;
}) {
  return (
    <div className="paper-row paper-thead" ref={measureRef}>
      <div className="paper-num">#</div>
      <div>Description</div>
      {showSac && <div className="paper-num">SAC</div>}
      <div className="paper-num">Qty/Hrs</div>
      <div>Unit</div>
      <div className="paper-num">Rate</div>
      <div className="paper-num">Amount</div>
    </div>
  );
}
