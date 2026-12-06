import { useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type Option = { id: string; label: string; sub?: string; group?: string };

/**
 * Paper-styled combobox: free text is always allowed; matching options appear below.
 * With `showAllWhenEmpty`, the whole list opens as soon as the field is focused or clicked.
 * ArrowUp/Down move, Enter picks the highlighted option, Escape closes.
 * While the field is empty nothing is highlighted until an arrow key is pressed, so Enter on an
 * empty field keeps its normal meaning (next field / new row) instead of picking the first item.
 */
export function Autocomplete({
  value,
  onChange,
  options,
  onPick,
  placeholder,
  className,
  footer,
  onKeyDown,
  bindEl,
  problem,
  ariaLabel,
  showAllWhenEmpty = true,
  dataField,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Option[];
  onPick: (o: Option) => void;
  placeholder?: string;
  className?: string;
  footer?: (close: () => void) => ReactNode;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>, open: boolean) => void;
  bindEl?: (el: HTMLInputElement | null) => void;
  problem?: string;
  ariaLabel?: string;
  showAllWhenEmpty?: boolean;
  dataField?: string;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // -1 = nothing highlighted
  const [active, setActive] = useState(-1);
  const blurTimer = useRef<number | undefined>(undefined);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return showAllWhenEmpty ? options.slice(0, 100) : [];
    const words = q.split(/\s+/);
    return options
      .filter((o) => words.every((w) => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(w)))
      .slice(0, 30);
  }, [value, options, showAllWhenEmpty]);

  const exact = matches.some((m) => m.label.toLowerCase() === value.trim().toLowerCase());
  const showList = open && (matches.length > 0 || Boolean(footer && value.trim() && !exact));
  const close = () => setOpen(false);

  const pick = (o: Option) => {
    onPick(o);
    setOpen(false);
  };

  return (
    <div className="relative">
      <input
        ref={bindEl}
        className={cn('pf', className)}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        aria-autocomplete="list"
        aria-expanded={showList}
        role="combobox"
        spellCheck={false}
        autoComplete="off"
        data-field={dataField}
        autoFocus={autoFocus}
        {...(problem ? { 'data-problem': '', title: problem } : {})}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(e.target.value.trim() ? 0 : -1);
        }}
        onFocus={() => {
          window.clearTimeout(blurTimer.current);
          setOpen(true);
          setActive(value.trim() ? 0 : -1);
        }}
        onMouseDown={() => {
          // Clicking an already-focused field (e.g. after Escape) opens the list again.
          if (!open) {
            setOpen(true);
            setActive(value.trim() ? 0 : -1);
          }
        }}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(e) => {
          if (showList && e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, matches.length - 1));
            return;
          }
          if (showList && e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
            return;
          }
          if (showList && e.key === 'Enter' && !e.shiftKey && active >= 0 && matches[active]) {
            e.preventDefault();
            pick(matches[active]!);
            return;
          }
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
            return;
          }
          onKeyDown?.(e, showList);
        }}
      />
      {showList && (
        <div
          className="absolute top-full left-0 z-30 mt-1 max-h-64 w-[min(110mm,100%)] min-w-[70mm] overflow-y-auto rounded-md border border-slate-200 bg-white py-1 text-[9pt] shadow-lg"
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
        >
          {matches.map((o, i) => (
            <div key={`${o.group ?? ''}${o.id}`}>
              {o.group && (i === 0 || matches[i - 1]?.group !== o.group) && (
                <div className="px-2.5 pt-1.5 pb-0.5 text-[7pt] font-semibold tracking-wide text-slate-400 uppercase">
                  {o.group}
                </div>
              )}
              <button
                type="button"
                tabIndex={-1}
                role="option"
                aria-selected={i === active}
                className={cn(
                  'block w-full px-2.5 py-1 text-left',
                  i === active ? 'bg-indigo-50' : 'hover:bg-slate-50',
                )}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o)}
              >
                <div className="font-medium text-slate-800">{o.label}</div>
                {o.sub && <div className="text-[7.5pt] text-slate-500">{o.sub}</div>}
              </button>
            </div>
          ))}
          {footer && value.trim() && !exact && (
            <div className="border-t border-slate-100 pt-1">{footer(close)}</div>
          )}
        </div>
      )}
    </div>
  );
}
