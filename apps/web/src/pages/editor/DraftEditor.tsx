import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { issueProblems, KNOWN_CURRENCIES, type CurrencyInfo } from '@billing/shared';
import { api } from '@/lib/api';
import { InvoicePaper } from '@/components/paper/InvoicePaper';
import { liveCompute, storedTotals, viewToPaperDoc, isBlank } from '@/components/paper/convert';
import type { PaperEditApi, QuickClientInput } from '@/components/paper/edit-api';
import type {
  ClientSnap,
  DocumentViewResponse,
  PaperContext,
  PaperDoc,
  PaperLine,
} from '@/components/paper/types';
import type { Client } from '@/lib/types';
import { addDays, defaultBankFor, newPaperDoc } from './defaults';
import { historyReducer, withNextLine } from './history';
import { applyOption, buildLineOptions, milestoneAmount, milestoneLabel } from './options';
import type { ClientDetail, EditorContextResponse, ProjectDetail } from './types';
import { useAutosave } from './useAutosave';
import { ActionBar } from './ActionBar';
import { lineHintsFor } from './hints';
import { SimpleEditor } from './SimpleEditor';
import { useIsNarrow } from '@/lib/media';

function toClientSnap(c: Client): ClientSnap {
  return { ...c };
}

export function DraftEditor({
  editorCtx,
  initialView,
  liveView,
  search,
  onCreated,
  onReload,
}: {
  editorCtx: EditorContextResponse;
  initialView: DocumentViewResponse | null;
  liveView: DocumentViewResponse | null;
  search: URLSearchParams;
  onCreated: (id: string) => void;
  onReload: () => void;
}) {
  const qc = useQueryClient();
  const company = editorCtx.company!;
  const [state, dispatch] = useReducer(historyReducer, null, () => ({
    doc: withNextLine(
      initialView ? viewToPaperDoc(initialView) : newPaperDoc(editorCtx, search.get('type')),
      company.defaultGstRate,
    ),
    past: [],
    future: [],
    tag: '',
    at: 0,
    version: 0,
  }));
  const doc = state.doc;
  const isDraft = doc.status === 'draft';
  const view = liveView ?? initialView;
  const [clientQuery, setClientQuery] = useState(initialView?.client?.displayName ?? '');
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const narrow = useIsNarrow();
  const [showPaper, setShowPaper] = useState(false);
  const [docId, setDocId] = useState<string | null>(doc.id);

  const apply = useCallback(
    (fn: (d: PaperDoc) => PaperDoc, tag?: string) => dispatch({ type: 'apply', fn, tag }),
    [],
  );

  // ── Lookups ──
  const clientDetail = useQuery({
    queryKey: ['client', doc.clientId],
    queryFn: () => api.get<ClientDetail>(`/api/clients/${doc.clientId}`),
    enabled: Boolean(doc.clientId) && isDraft,
  });
  const projectDetail = useQuery({
    queryKey: ['project', doc.projectId],
    queryFn: () => api.get<ProjectDetail>(`/api/projects/${doc.projectId}`),
    enabled: Boolean(doc.projectId) && isDraft,
  });
  const rateCards = useMemo(() => clientDetail.data?.rateCards ?? [], [clientDetail.data]);
  const milestones = useMemo(() => projectDetail.data?.milestones ?? [], [projectDetail.data]);
  const project = projectDetail.data?.project ?? null;

  const currencyInfo = (code: string): CurrencyInfo => {
    const c = editorCtx.currencies.find((x) => x.code === code);
    return c
      ? {
          code: c.code,
          symbol: c.symbol,
          minorDigits: c.minorDigits,
          wordsMajor: c.wordsMajor,
          wordsMinor: c.wordsMinor,
        }
      : (KNOWN_CURRENCIES[code] ?? { code, symbol: code, minorDigits: 2 });
  };
  const currency = isDraft ? currencyInfo(doc.currency) : { ...view!.currency };

  // ── Context: live for drafts, frozen snapshots for issued ──
  const client: ClientSnap | null = isDraft
    ? clientDetail.data
      ? toClientSnap(clientDetail.data.client)
      : doc.clientId
        ? (initialView?.client ?? null)
        : null
    : (view?.client ?? null);
  const bank = isDraft
    ? (editorCtx.banks.find((b) => b.id === doc.bankAccountId) ?? null)
    : (view?.bank ?? null);
  const live = liveCompute(doc, client, company, currency);
  const stored = !isDraft && view ? storedTotals(view) : null;

  const today = new Date().toISOString().slice(0, 10);
  const ribbon: PaperContext['ribbon'] = isDraft
    ? null
    : doc.status === 'cancelled'
      ? 'cancelled'
      : doc.docType !== 'invoice'
        ? null
        : doc.paymentStatus === 'paid'
          ? 'paid'
          : doc.dueDate && doc.dueDate < today
            ? 'overdue'
            : doc.paymentStatus === 'partial'
              ? 'partial'
              : 'unpaid';

  const paperCtx: PaperContext = {
    company: isDraft ? company : (view!.company ?? company),
    client,
    bank,
    project: isDraft
      ? project
        ? { id: project.id, name: project.name, poNumber: project.poNumber }
        : null
      : (view?.project ?? null),
    related: view?.related ?? null,
    currency,
    logoUrl: isDraft
      ? company.logoPath
        ? `/api/files/logo`
        : null
      : view?.document.id
        ? `/api/documents/${view.document.id}/asset/logo`
        : null,
    signatureUrl: isDraft
      ? company.signaturePath
        ? `/api/files/signature`
        : null
      : view?.document.id
        ? `/api/documents/${view.document.id}/asset/signature`
        : null,
    totals: stored ? stored.totals : live.totals,
    taxMode: isDraft ? live.taxMode : view!.document.taxMode,
    placeOfSupply: isDraft ? live.placeOfSupply : view!.document.placeOfSupply,
    words: isDraft ? live.words : (view!.document.amountInWords ?? ''),
    ribbon,
  };
  if (!isDraft) {
    if (!view!.company?.logoPath) paperCtx.logoUrl = null;
    if (!view!.company?.signaturePath) paperCtx.signatureUrl = null;
  }

  // ── Issue checklist ──
  const realLines = doc.lines.filter((l) => !isBlank(l));
  const check = issueProblems({
    clientId: doc.clientId,
    clientKind: client?.kind ?? null,
    clientGstin: client?.gstin ?? null,
    currency: doc.currency,
    exchangeRate: doc.exchangeRate,
    bankAccountId: doc.bankAccountId,
    issueDate: doc.issueDate,
    total: live.totals.total,
    lines: realLines.map((l) => ({
      title: l.title,
      sacCode: l.sacCode,
      isTaxable: l.isTaxable,
      lineKind: l.lineKind,
      quantity: l.quantity || '0',
      timesheetHours: l.timesheet.map((t) => t.hours),
    })),
  });
  // Problem paths use positions among real lines; editor lines keep the same order with the blank last.
  const problems: Record<string, string> = {};
  for (const p of check.problems) problems[p.field] ??= p.message;

  // ── Autosave ──
  const handleCreated = useCallback(
    (id: string) => {
      setDocId(id);
      apply((d) => ({ ...d, id }));
      void qc.invalidateQueries({ queryKey: ['documents'] });
      onCreated(id);
    },
    [apply, onCreated, qc],
  );
  const autosave = useAutosave({ ...doc, id: docId }, state.version, isDraft, handleCreated);

  // ── Field registry for keyboard flow ──
  const fields = useRef(new Map<string, HTMLElement>());
  const focusLine = (key: string, field: string) => {
    const el = fields.current.get(`${key}:${field}`);
    if (el) el.focus();
    else setTimeout(() => fields.current.get(`${key}:${field}`)?.focus(), 0);
  };

  // ── Actions ──
  const setCurrency = useCallback(
    (code: string) =>
      apply((d) => {
        const c = editorCtx.currencies.find((x) => x.code === code);
        return {
          ...d,
          currency: code,
          exchangeRate:
            code === 'INR'
              ? ''
              : d.currency === code && d.exchangeRate
                ? d.exchangeRate
                : c?.lastExchangeRate
                  ? String(Number(c.lastExchangeRate))
                  : '',
          bankAccountId: defaultBankFor(editorCtx, code) ?? d.bankAccountId,
        };
      }),
    [apply, editorCtx],
  );

  const pickClient = useCallback(
    async (id: string) => {
      const detail = await qc.fetchQuery({
        queryKey: ['client', id],
        queryFn: () => api.get<ClientDetail>(`/api/clients/${id}`),
      });
      const c = detail.client;
      setClientQuery(c.displayName);
      apply((d) => {
        const terms = c.paymentTermsDays ?? company.defaultPaymentTermsDays;
        const cur = editorCtx.currencies.find((x) => x.code === c.defaultCurrency);
        const sameCurrency = d.currency === c.defaultCurrency;
        return {
          ...d,
          clientId: c.id,
          projectId: detail.projects.some((p) => p.id === d.projectId) ? d.projectId : null,
          currency: c.defaultCurrency,
          exchangeRate:
            c.defaultCurrency === 'INR'
              ? ''
              : sameCurrency && d.exchangeRate
                ? d.exchangeRate
                : cur?.lastExchangeRate
                  ? String(Number(cur.lastExchangeRate))
                  : '',
          bankAccountId:
            sameCurrency && d.bankAccountId
              ? d.bankAccountId
              : (defaultBankFor(editorCtx, c.defaultCurrency) ?? d.bankAccountId),
          dueDate:
            d.docType === 'credit_note' || !d.issueDate
              ? d.dueDate
              : addDays(d.issueDate, d.docType === 'quotation' ? 30 : terms),
        };
      });
    },
    [apply, company.defaultPaymentTermsDays, editorCtx, qc],
  );

  const setProject = useCallback(
    (id: string | null) => {
      const p = clientDetail.data?.projects.find((x) => x.id === id);
      apply((d) => ({ ...d, projectId: id, poNumber: d.poNumber || p?.poNumber || '' }));
    },
    [apply, clientDetail.data],
  );

  // Pre-select client/project from the URL (?clientId=…&projectId=…) once.
  const preselected = useRef(false);
  useEffect(() => {
    if (preselected.current || initialView) return;
    preselected.current = true;
    const cid = search.get('clientId');
    const pid = search.get('projectId');
    if (cid)
      void Promise.resolve()
        .then(() => pickClient(cid))
        .then(() => {
          if (pid) apply((d) => ({ ...d, projectId: pid }));
        });
  }, [apply, initialView, pickClient, search]);

  // When a project loads, fill its PO number if empty.
  const poFilled = useRef<string | null>(null);
  useEffect(() => {
    if (!project || poFilled.current === project.id) return;
    poFilled.current = project.id;
    if (project.poNumber) apply((d) => (d.poNumber ? d : { ...d, poNumber: project.poNumber ?? '' }));
  }, [project, apply]);

  const editApi: PaperEditApi = {
    set: (key, value) => apply((d) => ({ ...d, [key]: value }), `set:${String(key)}`),
    setLine: (key, patch) =>
      apply(
        (d) => ({ ...d, lines: d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }),
        `line:${key}:${Object.keys(patch).join(',')}`,
      ),
    removeLine: (key) => apply((d) => ({ ...d, lines: d.lines.filter((l) => l.key !== key) })),
    moveLine: (from, to) =>
      apply((d) => {
        const lines = [...d.lines];
        const i = lines.findIndex((l) => l.key === from);
        const j = lines.findIndex((l) => l.key === to);
        if (i < 0 || j < 0) return d;
        const [m] = lines.splice(i, 1);
        lines.splice(j, 0, m!);
        return { ...d, lines };
      }),
    nextRow: (key) => {
      const i = doc.lines.findIndex((l) => l.key === key);
      const line = doc.lines[i];
      if (!line || isBlank(line)) return;
      const next = doc.lines[i + 1];
      if (next) focusLine(next.key, 'title');
    },
    pickLineOption: (key, option) =>
      apply((d) => ({
        ...d,
        lines: d.lines.map((l) =>
          l.key === key
            ? applyOption(l, option.id, d, {
                services: editorCtx.services,
                rateCards,
                milestones,
                project,
                defaultGst: company.defaultGstRate,
              })
            : l,
        ),
      })),
    clientQuery,
    setClientQuery: (v) => {
      setClientQuery(v);
      if (doc.clientId && v.trim() !== (client?.displayName ?? ''))
        apply((d) => ({ ...d, clientId: null, projectId: null }));
    },
    pickClient: (id) => void pickClient(id),
    createClient: async (input: QuickClientInput) => {
      const c = await api.post<Client>('/api/clients/quick', input);
      await qc.invalidateQueries({ queryKey: ['editor-context'] });
      await qc.invalidateQueries({ queryKey: ['clients'] });
      toast.success(`Client "${c.displayName}" added`);
      await pickClient(c.id);
    },
    setCurrency,
    setProject,
    clientOptions: editorCtx.clients.map((c) => ({
      id: c.id,
      label: c.displayName,
      sub: [c.kind === 'foreign' ? c.countryCode : (c.gstin ?? 'No GSTIN'), c.city]
        .filter(Boolean)
        .join(' · '),
    })),
    lineOptions: buildLineOptions(doc, editorCtx.services, rateCards, milestones, project),
    projects: (clientDetail.data?.projects ?? []).filter(
      (p) => p.status === 'active' || p.id === doc.projectId,
    ),
    milestones: milestones.map((m) => ({
      id: m.id,
      name: m.name,
      label: milestoneLabel(m, milestones),
      amountMinor: milestoneAmount(m, project?.contractValueMinor),
      status: m.status,
    })),
    banks: editorCtx.banks.filter((b) => b.isActive),
    currencies: editorCtx.currencies,
    lineHints: (line: PaperLine) => lineHintsFor(line, rateCards, currency),
    registerField: (lineKey, field, el) => {
      const k = `${lineKey}:${field}`;
      if (el) fields.current.set(k, el);
      else fields.current.delete(k);
    },
  };

  // ── Keyboard shortcuts ──
  const issueRef = useRef<() => void>(() => {});
  const pdfRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void autosave.saveNow();
      } else if (mod && e.key === 'Enter') {
        e.preventDefault();
        issueRef.current();
      } else if (mod && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        pdfRef.current();
      } else if (e.altKey && (e.key.toLowerCase() === 'n' || e.code === 'KeyN') && isDraft) {
        e.preventDefault();
        const last = doc.lines[doc.lines.length - 1];
        if (last) focusLine(last.key, 'title');
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === 'z' && isDraft) {
        e.preventDefault();
        dispatch({ type: 'undo' });
      } else if (
        mod &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z')) &&
        isDraft
      ) {
        e.preventDefault();
        dispatch({ type: 'redo' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [autosave, doc.lines, isDraft]);

  // ── Zoom (fit to window by default) ──
  const wrapRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const sheetPx = (210 / 25.4) * 96 + (window.innerWidth < 768 ? 8 : 48); // sheet + room for row tools
      setFitScale(Math.min(1.25, Math.max(0.4, el.clientWidth / sheetPx)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = zoom === 'fit' ? fitScale : zoom;

  return (
    <div className="-m-4 flex min-h-full flex-col bg-slate-100 md:-m-6 lg:flex-row">
      <div
        ref={wrapRef}
        className="min-w-0 flex-1 overflow-x-auto px-2 py-4 md:px-6"
        onBlur={() => void autosave.saveNow()}
      >
        {narrow && isDraft && (
          <div className="mb-3 flex rounded-md border border-slate-300 bg-white p-0.5 text-sm" role="tablist">
            <button
              role="tab"
              aria-selected={!showPaper}
              className={`flex-1 rounded px-3 py-1.5 ${!showPaper ? 'bg-slate-800 text-white' : ''}`}
              onClick={() => setShowPaper(false)}
            >
              Simple
            </button>
            <button
              role="tab"
              aria-selected={showPaper}
              className={`flex-1 rounded px-3 py-1.5 ${showPaper ? 'bg-slate-800 text-white' : ''}`}
              onClick={() => setShowPaper(true)}
            >
              View paper
            </button>
          </div>
        )}
        {narrow && isDraft && !showPaper ? (
          <SimpleEditor
            doc={doc}
            ctx={paperCtx}
            edit={editApi}
            problems={problems}
            lineResult={live.lineResult}
            currency={currency}
          />
        ) : (
          <div className={narrow ? 'mx-auto w-fit' : 'mx-auto w-fit pl-6'}>
            <InvoicePaper
              mode="edit"
              doc={{ ...doc, id: docId }}
              ctx={paperCtx}
              edit={isDraft && !narrow ? editApi : null}
              problems={problems}
              lineResult={stored ? stored.lineResult : live.lineResult}
              zoom={scale}
            />
          </div>
        )}
      </div>
      <ActionBar
        doc={{ ...doc, id: docId }}
        view={view}
        problems={check.problems}
        warnings={check.warnings}
        save={autosave}
        zoom={zoom}
        setZoom={setZoom}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        undo={() => dispatch({ type: 'undo' })}
        redo={() => dispatch({ type: 'redo' })}
        issueRef={issueRef}
        onReload={onReload}
        pdfRef={pdfRef}
        onFocusProblem={(field) => {
          const m = /^lines\.(\d+)\.(\w+)$/.exec(field);
          if (m) {
            const line = realLines[Number(m[1])];
            const el = document.querySelector<HTMLElement>(
              `[data-field="lines.${doc.lines.findIndex((l) => l.key === line?.key)}.${m[2]}"]`,
            );
            el?.focus();
            return;
          }
          document.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus();
        }}
      />
    </div>
  );
}
