import { useEffect, useState, type MutableRefObject } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Loader2, Redo2, Save, Send, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import type { IssueProblem } from '@billing/shared';
import { api } from '@/lib/api';
import { errorText } from '@/lib/form';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/dialog';
import type { DocumentViewResponse, PaperDoc } from '@/components/paper/types';
import type { SaveState } from './useAutosave';
import { IssuedActions } from './IssuedActions';

export function ActionBar({
  doc,
  view,
  problems,
  warnings,
  save,
  zoom,
  setZoom,
  canUndo,
  canRedo,
  undo,
  redo,
  issueRef,
  pdfRef,
  onFocusProblem,
}: {
  doc: PaperDoc;
  view: DocumentViewResponse | null;
  problems: IssueProblem[];
  warnings: IssueProblem[];
  save: { state: SaveState; error: string | null; saveNow: () => Promise<void>; dirty: boolean };
  zoom: number | 'fit';
  setZoom: (z: number | 'fit') => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  issueRef: MutableRefObject<() => void>;
  pdfRef: MutableRefObject<() => void>;
  onFocusProblem: (field: string) => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [checkOpen, setCheckOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const isDraft = doc.status === 'draft';

  const startIssue = () => {
    if (!isDraft) return;
    if (problems.length > 0) setCheckOpen(true);
    else setConfirmOpen(true);
  };
  useEffect(() => {
    issueRef.current = startIssue;
  });

  const issue = async () => {
    setBusy(true);
    try {
      await save.saveNow();
      if (!doc.id) throw new Error('The draft has not been saved yet');
      const r = await api.post<DocumentViewResponse>(`/api/documents/${doc.id}/issue`);
      qc.setQueryData(['document', doc.id], r);
      await qc.invalidateQueries({ queryKey: ['documents'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Issued ${r.document.number}`);
      setConfirmOpen(false);
      navigate(`/documents/${doc.id}?issued=${Date.now()}`, { replace: true });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm('Delete this draft?')) return;
    try {
      if (doc.id) await api.del(`/api/documents/${doc.id}`);
      await qc.invalidateQueries({ queryKey: ['documents'] });
      toast.success('Draft deleted');
      navigate('/documents');
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const zoomBtn = (z: number | 'fit', label: string) => (
    <button
      key={label}
      type="button"
      onClick={() => setZoom(z)}
      className={cn(
        'rounded px-1.5 py-0.5 text-xs',
        zoom === z ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-200',
      )}
    >
      {label}
    </button>
  );

  return (
    <aside className="sticky bottom-0 z-20 border-t border-slate-200 bg-white p-3 shadow-[0_-2px_8px_rgba(0,0,0,0.05)] lg:top-0 lg:h-[calc(100vh-3rem)] lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:border-t-0 lg:border-l lg:shadow-none print:hidden">
      <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-stretch">
        <div className="hidden text-xs text-slate-500 lg:block">
          {isDraft ? 'Draft' : doc.status === 'cancelled' ? 'Cancelled' : 'Issued'}
        </div>
        {isDraft ? (
          <>
            <SaveIndicator state={save.state} error={save.error} dirty={save.dirty} hasId={Boolean(doc.id)} />
            <Button variant="outline" onClick={() => void save.saveNow()} title="Ctrl+S">
              <Save /> Save draft
            </Button>
            <Popover open={checkOpen} onOpenChange={setCheckOpen}>
              <PopoverTrigger asChild>
                <Button
                  onClick={startIssue}
                  title="Ctrl+Enter"
                  className={problems.length ? 'bg-amber-600 hover:bg-amber-700' : ''}
                >
                  {problems.length ? <AlertTriangle /> : <Send />}
                  {problems.length
                    ? `Issue · ${problems.length} thing${problems.length > 1 ? 's' : ''} to fix`
                    : 'Issue'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-72" align="end">
                <div className="mb-2 text-sm font-medium">Before issuing</div>
                <ul className="space-y-1 text-sm">
                  {problems.map((p) => (
                    <li key={p.field + p.message}>
                      <button
                        className="text-left text-red-700 hover:underline"
                        onClick={() => {
                          setCheckOpen(false);
                          onFocusProblem(p.field);
                        }}
                      >
                        • {p.message}
                      </button>
                    </li>
                  ))}
                  {warnings.map((w) => (
                    <li key={w.message} className="text-amber-700">
                      • {w.message}
                    </li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
            {warnings.length > 0 && problems.length === 0 && (
              <p className="text-xs text-amber-700">{warnings.map((w) => w.message).join(' · ')}</p>
            )}
            <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={remove}>
              <Trash2 /> Delete
            </Button>
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="ghost"
                onClick={undo}
                disabled={!canUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={redo}
                disabled={!canRedo}
                title="Redo (Ctrl+Y)"
                aria-label="Redo"
              >
                <Redo2 />
              </Button>
            </div>
          </>
        ) : (
          view && <IssuedActions doc={doc} view={view} pdfRef={pdfRef} />
        )}
        <div className="flex items-center gap-1 lg:mt-2">
          <span className="mr-1 text-xs text-slate-500">Zoom</span>
          {zoomBtn('fit', 'Fit')}
          {zoomBtn(0.75, '75%')}
          {zoomBtn(1, '100%')}
          {zoomBtn(1.25, '125%')}
        </div>
        <p className="hidden text-[11px] leading-relaxed text-slate-400 lg:block">
          Tab: description → qty → rate · Enter: next row · Shift+Enter: detail line · Alt+N: new line ·
          Ctrl+S save · Ctrl+Enter issue · Ctrl+P PDF
        </p>
      </div>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent
          title="Issue this document?"
          description="Once issued, this bill can't be edited. It gets its number and its PDF is stored."
        >
          {warnings.length > 0 && (
            <p className="text-sm text-amber-700">{warnings.map((w) => w.message).join(' · ')}</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Not yet
            </Button>
            <Button onClick={issue} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <Send />} Issue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

function SaveIndicator({
  state,
  error,
  dirty,
  hasId,
}: {
  state: SaveState;
  error: string | null;
  dirty: boolean;
  hasId: boolean;
}) {
  if (state === 'saving')
    return (
      <span className="flex items-center gap-1 text-xs text-slate-500">
        <Loader2 className="size-3 animate-spin" /> Saving…
      </span>
    );
  if (state === 'error')
    return (
      <span className="text-xs text-red-600" title={error ?? ''}>
        Not saved — {error}
      </span>
    );
  if (!hasId) return <span className="text-xs text-slate-400">Starts saving once you type</span>;
  if (dirty) return <span className="text-xs text-slate-400">Unsaved changes</span>;
  return (
    <span className="flex items-center gap-1 text-xs text-emerald-700" data-testid="saved-indicator">
      <Check className="size-3" /> Saved
    </span>
  );
}
