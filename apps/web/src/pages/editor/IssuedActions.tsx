import { useEffect, useState, type MutableRefObject } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Copy, Download, FileMinus2, FileOutput, Printer, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { formatMoney, PAYMENT_MODE_LABELS, type PaymentMode } from '@billing/shared';
import { api } from '@/lib/api';
import { errorText } from '@/lib/form';
import { downloadBlob, fmtDate, fmtDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import type { DocumentViewResponse, PaperDoc } from '@/components/paper/types';
import { issuedExtras } from './issued-extras';

export async function downloadPdf(id: string) {
  const res = await fetch(`/api/documents/${id}/pdf`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not create the PDF');
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'document.pdf';
  downloadBlob(await res.blob(), name);
}

/** Prints the stored PDF through a hidden iframe (identical to the downloaded file). */
export async function printPdf(id: string) {
  const res = await fetch(`/api/documents/${id}/pdf?inline=1`, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('Could not load the PDF');
  const url = URL.createObjectURL(await res.blob());
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.src = url;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 60_000);
  };
  document.body.appendChild(frame);
}

export function IssuedActions({
  doc,
  view,
  pdfRef,
  onReload,
}: {
  doc: PaperDoc;
  view: DocumentViewResponse;
  pdfRef: MutableRefObject<() => void>;
  onReload: () => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const id = view.document.id;
  const cur = {
    code: view.currency.code,
    symbol: view.currency.symbol,
    minorDigits: view.currency.minorDigits,
  };
  const issued = doc.status === 'issued';
  const isInvoice = doc.docType === 'invoice';

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  };
  const pdf = () => run('pdf', () => downloadPdf(id));
  const pays = useQuery({
    queryKey: ['document-payments', id],
    queryFn: () =>
      api.get<
        Array<{
          id: string;
          paymentId: string;
          receiptNumber: string;
          receivedDate: string;
          mode: PaymentMode;
          amountMinor: number;
          tdsMinor: number;
        }>
      >(`/api/documents/${id}/payments`),
    enabled: isInvoice,
  });
  const fixedLimit: Record<string, number> = { INR: 50000, USD: 1000, EUR: 1000 };
  const writeOffLimit = Math.max(
    Math.floor(view.document.totalMinor / 100),
    fixedLimit[view.currency.code] ?? 1000,
  );
  const canWriteOff =
    issued &&
    isInvoice &&
    (view.outstandingMinor ?? 0) > 0 &&
    (view.outstandingMinor ?? 0) <= writeOffLimit &&
    (pays.data?.length ?? 0) > 0;
  const writeOff = () =>
    run('writeoff', async () => {
      if (
        !confirm(
          `Write off the remaining ${formatMoney(view.outstandingMinor ?? 0, cur)} and mark the invoice paid?`,
        )
      )
        return;
      const r = await api.post<DocumentViewResponse>(`/api/documents/${id}/write-off`, {
        reason: 'Small difference',
      });
      qc.setQueryData(['document', id], r);
      await qc.invalidateQueries({ queryKey: ['documents'] });
      toast.success('Difference written off');
      onReload();
    });
  useEffect(() => {
    pdfRef.current = () => void pdf();
  });

  const copy = (mode: 'duplicate' | 'convert' | 'credit-note') =>
    run(mode, async () => {
      const r = await api.post<{ id: string }>(`/api/documents/${id}/${mode}`);
      await qc.invalidateQueries({ queryKey: ['documents'] });
      toast.success(
        mode === 'duplicate'
          ? 'Copy created as a draft'
          : mode === 'convert'
            ? 'Invoice draft created'
            : 'Credit note draft created',
      );
      navigate(`/documents/${r.id}`);
    });

  const cancel = () =>
    run('cancel', async () => {
      const r = await api.post<DocumentViewResponse>(`/api/documents/${id}/cancel`, { reason });
      qc.setQueryData(['document', id], r);
      await qc.invalidateQueries({ queryKey: ['documents'] });
      setCancelOpen(false);
      toast.success('Cancelled');
      onReload();
    });

  return (
    <>
      <div className="space-y-1 rounded-md bg-slate-50 p-2.5 text-xs text-slate-600 lg:w-full">
        <div className="text-sm font-semibold text-slate-900">{view.document.number}</div>
        <div>Issued {fmtDateTime(view.document.issuedAt)}</div>
        {isInvoice && view.outstandingMinor !== null && view.outstandingMinor !== undefined && (
          <div>
            Outstanding: <b>{formatMoney(view.outstandingMinor, cur)}</b>
          </div>
        )}
        {doc.status === 'cancelled' && (
          <div className="text-red-700">Cancelled: {view.document.cancelReason}</div>
        )}
        {view.related && (
          <div>
            Linked:{' '}
            <Link className="text-brand-700 hover:underline" to={`/documents/${view.related.id}`}>
              {view.related.number ?? 'draft'}
            </Link>
          </div>
        )}
        {view.document.pdfSha256 && (
          <div className="truncate" title={`SHA-256 ${view.document.pdfSha256}`}>
            PDF SHA-256 {view.document.pdfSha256.slice(0, 12)}…
          </div>
        )}
      </div>
      {isInvoice && (pays.data?.length ?? 0) > 0 && (
        <div className="space-y-1 rounded-md border border-slate-200 p-2.5 text-xs lg:w-full">
          <div className="font-medium text-slate-700">Payments</div>
          {pays.data!.map((pm) => (
            <Link
              key={pm.id}
              to={`/payments/${pm.paymentId}`}
              className="flex justify-between gap-2 hover:underline"
            >
              <span>
                {pm.receiptNumber} · {fmtDate(pm.receivedDate)} · {PAYMENT_MODE_LABELS[pm.mode]}
              </span>
              <span className="tabular-nums">
                {formatMoney(pm.amountMinor, cur)}
                {pm.tdsMinor ? ` + TDS ${formatMoney(pm.tdsMinor, cur)}` : ''}
              </span>
            </Link>
          ))}
        </div>
      )}
      {canWriteOff && (
        <Button variant="outline" onClick={writeOff} disabled={busy !== null}>
          Write off difference
        </Button>
      )}
      <Button onClick={pdf} disabled={busy === 'pdf'} title="Ctrl+P">
        <Download /> {busy === 'pdf' ? 'Preparing…' : 'Download PDF'}
      </Button>
      <Button variant="outline" onClick={() => run('print', () => printPdf(id))}>
        <Printer /> Print
      </Button>
      {issuedExtras.map((X, i) => (
        <X key={i} doc={doc} view={view} onReload={onReload} />
      ))}
      {issued && isInvoice && (
        <Button
          variant="outline"
          onClick={() => navigate(`/payments/new?clientId=${view.document.clientId}&documentId=${id}`)}
        >
          <Wallet /> Record payment
        </Button>
      )}
      {issued && isInvoice && (
        <Button variant="outline" onClick={() => copy('credit-note')} disabled={busy !== null}>
          <FileMinus2 /> Create credit note
        </Button>
      )}
      {issued && (doc.docType === 'quotation' || doc.docType === 'proforma') && (
        <Button variant="outline" onClick={() => copy('convert')} disabled={busy !== null}>
          <FileOutput /> Convert to invoice
        </Button>
      )}
      <Button variant="outline" onClick={() => copy('duplicate')} disabled={busy !== null}>
        <Copy /> Duplicate
      </Button>
      {issued && (
        <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => setCancelOpen(true)}>
          <Ban /> Cancel
        </Button>
      )}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent
          title={`Cancel ${view.document.number}?`}
          description="Allowed only while no payment is allocated. The number is kept and never reused; the PDF gets a CANCELLED stamp."
        >
          <Field label="Reason">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} autoFocus />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={cancel}
              disabled={reason.trim().length < 3 || busy === 'cancel'}
            >
              Cancel document
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
