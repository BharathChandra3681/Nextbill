import { useState } from 'react';
import { minorToDecimalString, parseMoney } from '@billing/shared';
import { Input } from './ui/input';
import { cn } from '@/lib/utils';

/** Text input for amounts: shows "2500.00", reports minor units (or null when empty). */
export function MoneyInput({
  value,
  onChange,
  symbol,
  minorDigits = 2,
  className,
  ...rest
}: {
  value: number | null | undefined;
  onChange: (minor: number | null) => void;
  symbol?: string;
  minorDigits?: number;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const show = (v: number | null | undefined) =>
    v === null || v === undefined ? '' : minorToDecimalString(v, minorDigits);
  const [text, setText] = useState(show(value));
  const [prev, setPrev] = useState(value);
  // Sync when the value changes from outside (not from our own typing).
  if (prev !== value) {
    setPrev(value);
    if (parseMoney(text, minorDigits) !== (value ?? null)) setText(show(value));
  }
  return (
    <div className={cn('relative', className)}>
      {symbol && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-slate-400"
        >
          {symbol}
        </span>
      )}
      <Input
        inputMode="decimal"
        value={text}
        className={cn('text-right tabular-nums', symbol && 'pl-7')}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseMoney(e.target.value, minorDigits));
        }}
        onBlur={() => {
          const p = parseMoney(text, minorDigits);
          setText(p === null ? '' : minorToDecimalString(p, minorDigits));
        }}
        {...rest}
      />
    </div>
  );
}
