import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react';
import { formatMoney, formatQty, minorToDecimalString, parseMoney, type CurrencyInfo } from '@billing/shared';
import { fmtDate } from '@/lib/utils';
import { cn } from '@/lib/utils';

/** True when fields render as inputs (edit mode on a draft). */
export const EditableContext = createContext(false);
export const useEditable = () => useContext(EditableContext);

/** Problems keyed by field path (e.g. "lines.0.sacCode") → message, shown as a soft red underline. */
export const ProblemsContext = createContext<Record<string, string>>({});
const useProblem = (field?: string) => {
  const problems = useContext(ProblemsContext);
  return field ? problems[field] : undefined;
};

type Common = {
  className?: string;
  style?: CSSProperties;
  placeholder?: string;
  problem?: string;
  tabIndex?: number;
  'aria-label'?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLElement>;
  bindEl?: (el: HTMLElement | null) => void;
  dataField?: string;
};

function problemProps(msg?: string) {
  return msg ? { 'data-problem': '', title: msg } : {};
}

/** Single-line text. */
export function PText({
  value,
  onChange,
  bindEl,
  ...p
}: Common & { value: string; onChange?: (v: string) => void }) {
  const editable = useEditable() && Boolean(onChange);
  const problem = useProblem(p.problem);
  if (!editable)
    return (
      <span className={cn('pf', p.className)} style={p.style}>
        {value}
      </span>
    );
  return (
    <input
      ref={bindEl as React.Ref<HTMLInputElement>}
      className={cn('pf', p.className)}
      style={p.style}
      value={value}
      placeholder={p.placeholder}
      onChange={(e) => onChange!(e.target.value)}
      tabIndex={p.tabIndex}
      aria-label={p['aria-label'] ?? p.placeholder}
      onKeyDown={p.onKeyDown as React.KeyboardEventHandler<HTMLInputElement>}
      data-field={p.dataField}
      {...problemProps(problem)}
    />
  );
}

/** Multi-line text (auto-growing). Empty + read-only renders nothing. */
export function PArea({
  value,
  onChange,
  bindEl,
  ...p
}: Common & { value: string; onChange?: (v: string) => void }) {
  const editable = useEditable() && Boolean(onChange);
  const problem = useProblem(p.problem);
  if (!editable)
    return value ? (
      <div className={cn('pf', p.className)} style={p.style}>
        {value}
      </div>
    ) : null;
  return (
    <textarea
      ref={bindEl as React.Ref<HTMLTextAreaElement>}
      className={cn('pf', p.className)}
      style={p.style}
      value={value}
      rows={1}
      placeholder={p.placeholder}
      onChange={(e) => onChange!(e.target.value)}
      tabIndex={p.tabIndex}
      aria-label={p['aria-label'] ?? p.placeholder}
      onKeyDown={p.onKeyDown as React.KeyboardEventHandler<HTMLTextAreaElement>}
      data-field={p.dataField}
      {...problemProps(problem)}
    />
  );
}

/** Decimal quantity like "42.5". */
export function PQty({
  value,
  onChange,
  bindEl,
  ...p
}: Common & { value: string; onChange?: (v: string) => void }) {
  const editable = useEditable() && Boolean(onChange);
  const problem = useProblem(p.problem);
  if (!editable)
    return (
      <span className={cn('pf num', p.className)} style={p.style}>
        {formatQty(value || null)}
      </span>
    );
  return (
    <input
      ref={bindEl as React.Ref<HTMLInputElement>}
      className={cn('pf num', p.className)}
      style={p.style}
      inputMode="decimal"
      value={value}
      placeholder={p.placeholder}
      onChange={(e) => onChange!(e.target.value.replace(/[^\d.]/g, ''))}
      tabIndex={p.tabIndex}
      aria-label={p['aria-label'] ?? p.placeholder}
      onKeyDown={p.onKeyDown as React.KeyboardEventHandler<HTMLInputElement>}
      data-field={p.dataField}
      {...problemProps(problem)}
    />
  );
}

/** Money: shows formatted with symbol when read-only, plain decimal while editing. */
export function PMoney({
  value,
  onChange,
  currency,
  showSymbol = true,
  hideZero = false,
  bindEl,
  ...p
}: Common & {
  value: number | null;
  onChange?: (v: number | null) => void;
  currency: CurrencyInfo;
  showSymbol?: boolean;
  hideZero?: boolean;
}) {
  const editable = useEditable() && Boolean(onChange);
  const problem = useProblem(p.problem);
  const [text, setText] = useState<string | null>(null);
  if (!editable)
    return (
      <span className={cn('pf num', p.className)} style={p.style}>
        {value === null || (hideZero && value === 0)
          ? ''
          : formatMoney(value, currency, { symbol: showSymbol })}
      </span>
    );
  const shown =
    text ?? (value === null || value === 0 ? '' : minorToDecimalString(value, currency.minorDigits));
  return (
    <input
      ref={bindEl as React.Ref<HTMLInputElement>}
      className={cn('pf num', p.className)}
      style={p.style}
      inputMode="decimal"
      value={shown}
      placeholder={p.placeholder}
      onFocus={() => setText(shown)}
      onChange={(e) => {
        setText(e.target.value);
        onChange!(parseMoney(e.target.value, currency.minorDigits));
      }}
      onBlur={() => setText(null)}
      tabIndex={p.tabIndex}
      aria-label={p['aria-label'] ?? p.placeholder}
      onKeyDown={p.onKeyDown as React.KeyboardEventHandler<HTMLInputElement>}
      data-field={p.dataField}
      {...problemProps(problem)}
    />
  );
}

/** Date: native date input while editing, "05 Dec 2026" read-only. */
export function PDate({
  value,
  onChange,
  bindEl,
  ...p
}: Common & { value: string | null; onChange?: (v: string | null) => void }) {
  const editable = useEditable() && Boolean(onChange);
  const problem = useProblem(p.problem);
  if (!editable)
    return (
      <span className={cn('pf', p.className)} style={p.style}>
        {fmtDate(value)}
      </span>
    );
  return (
    <input
      type="date"
      className={cn('pf', p.className)}
      style={p.style}
      value={value ?? ''}
      onChange={(e) => onChange!(e.target.value || null)}
      tabIndex={p.tabIndex}
      aria-label={p['aria-label']}
      data-field={p.dataField}
      {...problemProps(problem)}
    />
  );
}

/** Select that prints as its option label. */
export function PSelect({
  value,
  onChange,
  options,
  ...p
}: Common & {
  value: string;
  onChange?: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  const editable = useEditable() && Boolean(onChange);
  const problem = useProblem(p.problem);
  const label = options.find((o) => o.value === value)?.label ?? '';
  if (!editable)
    return (
      <span className={cn('pf', p.className)} style={p.style}>
        {label}
      </span>
    );
  return (
    <select
      className={cn('pf', p.className)}
      style={p.style}
      value={value}
      onChange={(e) => onChange!(e.target.value)}
      tabIndex={p.tabIndex}
      aria-label={p['aria-label']}
      data-field={p.dataField}
      {...problemProps(problem)}
    >
      {p.placeholder !== undefined && <option value="">{p.placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Wraps something that only appears while editing. */
export function EditOnly({ children }: { children: ReactNode }) {
  return useEditable() ? <>{children}</> : null;
}
