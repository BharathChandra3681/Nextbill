/* eslint-disable react-hooks/refs -- pagination measures rendered blocks through ref callbacks created during render; refs are only read inside those callbacks and in rAF. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { LineResult } from '@billing/shared';
import './paper.css';
import { EditApiContext, type PaperEditApi } from './edit-api';
import { EditableContext, ProblemsContext } from './fields';
import {
  BankBlock,
  Footer,
  Letterhead,
  NotesBlock,
  Parties,
  SignBlock,
  Summary,
  Title,
  Words,
} from './blocks';
import { LineRow, TableHead } from './LineRow';
import { isBlank } from './convert';
import { AnnexurePages, annexurePages } from './Annexure';
import type { PaperContext, PaperDoc } from './types';
import { ReceiptHead, ReceiptParties, ReceiptRow, ReceiptSummary, type ReceiptData } from './receipt';

export type InvoicePaperProps = {
  /** "edit": on-screen sheet (editable when `edit` is given and the document is a draft). "print": the PDF. */
  mode: 'edit' | 'print';
  doc: PaperDoc;
  ctx: PaperContext;
  edit?: PaperEditApi | null;
  problems?: Record<string, string>;
  lineResult: (key: string) => LineResult;
  /** Called once fonts, images and pagination have settled (print route → PDF engine). */
  onReady?: () => void;
  /** Extra full pages appended after the document (e.g. timesheet annexure). */
  extraPages?: (total: number, first: number) => ReactNode;
  extraPageCount?: number;
  zoom?: number;
  /** Render a payment receipt with the same letterhead, pagination and footer. */
  receipt?: ReceiptData | null;
};

type Layout = { cap: number; thead: number; h: Record<string, number> };
const MM_PER_CAP = 264; // 297 − 12 − 12 − 9 (footer)

function sameLayout(a: Layout | null, b: Layout) {
  if (!a || Math.abs(a.cap - b.cap) > 0.01 || Math.abs(a.thead - b.thead) > 0.01) return false;
  const ka = Object.keys(a.h);
  const kb = Object.keys(b.h);
  return ka.length === kb.length && kb.every((k) => Math.abs((a.h[k] ?? -1) - b.h[k]!) < 0.01);
}

/** Splits blocks into pages; rows carry the table header on the first row of each page. */
export function paginate(order: string[], layout: Layout | null, isRow: (id: string) => boolean) {
  if (!layout || layout.cap <= 0) return { pages: [order], used: [0], headFirst: new Set<string>() };
  const pages: string[][] = [[]];
  const used = [0];
  const headFirst = new Set<string>();
  let rowsOnPage = false;
  for (const id of order) {
    const row = isRow(id);
    let need = (layout.h[id] ?? 0) + (row && !rowsOnPage ? layout.thead : 0);
    const cur = pages.length - 1;
    if (used[cur]! + need > layout.cap + 0.5 && pages[cur]!.length > 0) {
      pages.push([]);
      used.push(0);
      rowsOnPage = false;
      need = (layout.h[id] ?? 0) + (row ? layout.thead : 0);
    }
    const p = pages.length - 1;
    if (row && !rowsOnPage) {
      headFirst.add(id);
      rowsOnPage = true;
    }
    pages[p]!.push(id);
    used[p]! += need;
  }
  return { pages, used, headFirst };
}

export function InvoicePaper({
  mode,
  doc,
  ctx,
  edit,
  problems = {},
  lineResult,
  onReady,
  extraPages,
  extraPageCount = 0,
  zoom = 1,
  receipt = null,
}: InvoicePaperProps) {
  const editable = mode === 'edit' && Boolean(edit) && doc.status === 'draft';
  const showSac = ctx.company.showSacColumn;
  const lines = editable ? doc.lines : doc.lines.filter((l) => !isBlank(l));
  const lineKeys = new Set(lines.map((l) => l.key));
  const receiptRows = receipt ? receipt.allocations.map((a) => `ra:${a.id}`) : [];
  const order = receipt
    ? ['head', ...receiptRows, 'summary', 'words', 'sign']
    : ['head', ...lines.map((l) => l.key), 'summary', 'words', 'bank', 'notes', 'sign'];
  const isRowId = (id: string) => lineKeys.has(id) || id.startsWith('ra:');
  const showTds = Boolean(receipt?.allocations.some((a) => a.tdsMinor > 0));

  // ── Measurement (ResizeObserver → heights → pagination) ──
  const [layout, setLayout] = useState<Layout | null>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const [refCache] = useState(() => new Map<string, (el: HTMLElement | null) => void>());
  const capRef = useRef<HTMLDivElement | null>(null);
  const theadEl = useRef<HTMLElement | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const frame = useRef(0);

  const measure = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const cap = capRef.current?.getBoundingClientRect().height ?? 0;
      const thead = theadEl.current?.getBoundingClientRect().height ?? 0;
      const h: Record<string, number> = {};
      elements.current.forEach((el, id) => (h[id] = el.getBoundingClientRect().height));
      const next = { cap, thead, h };
      setLayout((prev) => (sameLayout(prev, next) ? prev : next));
    });
  }, []);

  const getObserver = () => (observer.current ??= new ResizeObserver(() => measure()));

  const register = (id: string) => {
    let fn = refCache.get(id);
    if (!fn) {
      fn = (el: HTMLElement | null) => {
        const prev = elements.current.get(id);
        if (prev && prev !== el) getObserver().unobserve(prev);
        if (el) {
          elements.current.set(id, el);
          getObserver().observe(el);
        } else elements.current.delete(id);
        measure();
      };
      refCache.set(id, fn);
    }
    return fn;
  };
  const theadRef = useCallback(
    (el: HTMLElement | null) => {
      if (el) {
        theadEl.current = el;
        measure();
      }
    },
    [measure],
  );
  const capRefCb = useCallback(
    (el: HTMLDivElement | null) => {
      capRef.current = el;
      if (el) measure();
    },
    [measure],
  );

  useEffect(() => () => observer.current?.disconnect(), []);

  const { pages, used, headFirst } = paginate(order, layout, isRowId);
  const annex = receipt ? [] : annexurePages(lines.filter((l) => !isBlank(l)));
  const totalPages = pages.length + annex.length + extraPageCount;
  const annexure = annex.length ? (
    <AnnexurePages
      doc={doc}
      clientName={ctx.client?.displayName ?? ''}
      pages={annex}
      first={pages.length + 1}
      total={totalPages}
    />
  ) : null;
  const pageOf = new Map<string, number>();
  pages.forEach((ids, i) => ids.forEach((id) => pageOf.set(id, i)));

  // ── Print readiness: fonts + images loaded and layout stable for a moment ──
  const readyCalled = useRef(false);
  useEffect(() => {
    if (!onReady || readyCalled.current || !layout || layout.cap <= 0) return;
    const t = window.setTimeout(async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images).map((img) =>
          img.complete ? null : new Promise((r) => img.addEventListener('load', r, { once: true })),
        ),
      );
      if (!readyCalled.current) {
        readyCalled.current = true;
        onReady();
      }
    }, 400);
    return () => window.clearTimeout(t);
  }, [layout, onReady]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const onDragEnd = (e: DragEndEvent) => {
    if (edit && e.over && e.active.id !== e.over.id) edit.moveLine(String(e.active.id), String(e.over.id));
  };

  const cols = showSac ? '6mm 1fr 14mm 14mm 11mm 21mm 25mm' : '6mm 1fr 14mm 11mm 21mm 25mm';
  const rootStyle = { '--accent': ctx.company.accentColor, '--paper-cols': cols, zoom } as CSSProperties;
  const watermark = doc.status === 'draft' ? 'DRAFT' : doc.status === 'cancelled' ? 'CANCELLED' : null;

  const block = (id: string): ReactNode => {
    switch (id) {
      case 'head':
        return (
          <div key="head" ref={register('head')} className="pb" style={{ display: 'flow-root' }}>
            <Letterhead ctx={ctx} />
            {receipt ? (
              <>
                <div className="paper-title">
                  <h1>PAYMENT RECEIPT</h1>
                </div>
                <ReceiptParties r={receipt} />
              </>
            ) : (
              <>
                <Title doc={doc} ctx={ctx} />
                <Parties doc={doc} ctx={ctx} />
              </>
            )}
          </div>
        );
      case 'summary':
        if (receipt)
          return (
            <div key="summary" ref={register('summary')} style={{ display: 'flow-root' }}>
              <ReceiptSummary r={receipt} />
            </div>
          );
        return (
          <div key="summary" ref={register('summary')} style={{ display: 'flow-root' }}>
            <Summary doc={doc} ctx={ctx} currency={ctx.currency} />
          </div>
        );
      case 'words':
        return (
          <div key="words" ref={register('words')} style={{ display: 'flow-root' }}>
            <Words ctx={ctx} />
          </div>
        );
      case 'bank':
        return (
          <div key="bank" ref={register('bank')} style={{ display: 'flow-root' }}>
            <BankBlock doc={doc} ctx={ctx} />
          </div>
        );
      case 'notes':
        return (
          <div key="notes" ref={register('notes')} style={{ display: 'flow-root' }}>
            <NotesBlock doc={doc} />
          </div>
        );
      case 'sign':
        return (
          <div key="sign" ref={register('sign')} style={{ display: 'flow-root' }}>
            <SignBlock ctx={ctx} />
          </div>
        );
      default: {
        if (receipt && id.startsWith('ra:')) {
          const i = receipt.allocations.findIndex((a) => `ra:${a.id}` === id);
          return <ReceiptRow key={id} r={receipt} i={i} showTds={showTds} measureRef={register(id)} />;
        }
        const idx = lines.findIndex((l) => l.key === id);
        const line = lines[idx]!;
        return (
          <LineRow
            key={id}
            line={line}
            index={idx}
            result={lineResult(id)}
            currency={ctx.currency}
            showSac={showSac}
            isLast={editable && idx === lines.length - 1}
            measureRef={register(id)}
          />
        );
      }
    }
  };

  const withHead = (id: string, pageIndex: number): ReactNode[] =>
    headFirst.has(id)
      ? [
          receipt ? (
            <div key={`thead-${pageIndex}`} ref={theadRef}>
              <ReceiptHead showTds={showTds} />
            </div>
          ) : (
            <TableHead key={`thead-${pageIndex}`} showSac={showSac} measureRef={theadRef} />
          ),
          block(id),
        ]
      : [block(id)];

  const fillerMm = (pi: number) =>
    layout && layout.cap > 0 ? Math.max(0, ((layout.cap - used[pi]!) / layout.cap) * MM_PER_CAP) : 0;

  let body: ReactNode;
  if (mode === 'print') {
    body = (
      <>
        {pages.map((ids, pi) => (
          <div className="paper-sheet" key={`page-${pi}`}>
            {watermark && (
              <div className={`paper-watermark ${doc.status}`}>
                <span>{watermark}</span>
              </div>
            )}
            <div className="paper-content">{ids.flatMap((id) => withHead(id, pi))}</div>
            <div className="paper-footer-abs">
              <Footer page={pi + 1} pages={totalPages} />
            </div>
            {pi === 0 && <div ref={capRefCb} className="paper-capacity" />}
          </div>
        ))}
        {annexure}
        {extraPages?.(totalPages, pages.length + annex.length + 1)}
      </>
    );
  } else {
    // Continuous flow with page-break guides; blocks never remount while typing.
    const children: ReactNode[] = [];
    order.forEach((id) => {
      const pi = pageOf.get(id) ?? 0;
      const firstOnPage = pages[pi]![0] === id;
      if (firstOnPage && pi > 0) {
        children.push(
          <div key={`brk-${pi}`} className="paper-break" aria-hidden>
            <div style={{ height: `${fillerMm(pi - 1)}mm` }} />
            <div style={{ margin: '0 12mm' }}>
              <Footer page={pi} pages={totalPages} />
            </div>
            <div style={{ height: '12mm' }} />
            <div className="paper-break-gap">
              <span>Page {pi + 1}</span>
            </div>
            <div className="paper-break-top" />
          </div>,
        );
      }
      children.push(...withHead(id, pi));
    });
    const last = pages.length - 1;
    children.push(
      <div key="end" aria-hidden>
        <div style={{ height: `${fillerMm(last)}mm` }} />
        <Footer page={pages.length} pages={totalPages} />
        <div style={{ height: '12mm' }} />
      </div>,
    );
    body = (
      <div className="paper-flow">
        <div ref={capRefCb} className="paper-capacity" />
        {watermark &&
          pages.map((_, pi) => (
            <div
              key={`wm-${pi}`}
              className={`paper-watermark ${doc.status}`}
              style={{ top: `calc(${pi} * 305mm)`, height: '297mm', bottom: 'auto' }}
            >
              <span>{watermark}</span>
            </div>
          ))}
        {ctx.ribbon && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              width: '40mm',
              height: '40mm',
              overflow: 'hidden',
              pointerEvents: 'none',
            }}
          >
            <div className={`paper-ribbon ${ctx.ribbon}`}>{ctx.ribbon.toUpperCase()}</div>
          </div>
        )}
        {editable ? (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext
              items={lines.slice(0, -1).map((l) => l.key)}
              strategy={verticalListSortingStrategy}
            >
              {children}
            </SortableContext>
          </DndContext>
        ) : (
          children
        )}
      </div>
    );
    if (annexure || extraPages)
      body = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8mm' }}>
          {body}
          {annexure}
          {extraPages?.(totalPages, pages.length + annex.length + 1)}
        </div>
      );
  }

  return (
    <EditableContext.Provider value={editable}>
      <EditApiContext.Provider value={editable ? (edit ?? null) : null}>
        <ProblemsContext.Provider value={editable ? problems : {}}>
          <div className={`paper-root mode-${mode}`} style={rootStyle} data-pages={totalPages}>
            {body}
          </div>
        </ProblemsContext.Provider>
      </EditApiContext.Provider>
    </EditableContext.Provider>
  );
}
