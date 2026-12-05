import { useEffect, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';

export function ListToolbar({
  q,
  onSearch,
  placeholder = 'Search…',
  children,
  onExport,
}: {
  q?: string;
  onSearch: (q: string) => void;
  placeholder?: string;
  children?: React.ReactNode;
  onExport?: () => void;
}) {
  const [text, setText] = useState(q ?? '');
  const [prevQ, setPrevQ] = useState(q);
  if (prevQ !== q) {
    setPrevQ(q);
    setText(q ?? '');
  }
  useEffect(() => {
    const t = setTimeout(() => {
      if ((q ?? '') !== text) onSearch(text);
    }, 300);
    return () => clearTimeout(t);
  }, [text, q, onSearch]);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
      <div className="relative min-w-48 flex-1 sm:max-w-xs">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          className="pl-8"
          aria-label="Search"
        />
      </div>
      {children}
      <div className="flex-1" />
      {onExport && (
        <Button variant="outline" size="sm" onClick={onExport}>
          <Download /> CSV
        </Button>
      )}
    </div>
  );
}
