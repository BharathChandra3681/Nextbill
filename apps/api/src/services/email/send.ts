import { and, eq, sql } from 'drizzle-orm';
import { numberToFileName, type EmailTemplateKey } from '@billing/shared';
import { db } from '../../db/client';
import { emailLog, documents } from '../../db/schema';
import { HttpError, conflict } from '../../lib/errors';
import { logActivity } from '../activity';
import { documentView } from '../documents';
import { getPdf } from '../issue';
import { outstandingOf } from '../outstanding';
import { documentVars, getTemplate, longDate, renderTemplate } from './templates';
import { fromAddress, getTransport, type Attachment } from './transport';

export const MAX_ATTEMPTS = 3;

export type EmailDraft = {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  attachmentName: string;
  hasTimesheet: boolean;
  kind: 'document' | 'reminder';
  templateKey: EmailTemplateKey;
};

/** Hook for queueing retries (set by the job runner when pg-boss is running). */
let enqueueRetry: ((logId: string, attachTimesheet: boolean) => Promise<void>) | null = null;
export function setRetryQueue(fn: typeof enqueueRetry) {
  enqueueRetry = fn;
}

export function reminderKeyFor(
  dueDate: string | null,
  today = new Date().toISOString().slice(0, 10),
): EmailTemplateKey {
  return dueDate && dueDate < today ? 'reminder_after' : 'reminder_before';
}

/** The email dialog pre-filled from the template and the client. */
export async function buildDocumentEmail(id: string, kind: 'document' | 'reminder'): Promise<EmailDraft> {
  const v = await documentView(id);
  if (v.document.status === 'draft') throw conflict('Drafts cannot be emailed. Issue the document first.');
  const outstanding = v.document.docType === 'invoice' ? await outstandingOf(id) : null;
  const key: EmailTemplateKey = kind === 'reminder' ? reminderKeyFor(v.document.dueDate) : v.document.docType;
  const tpl = await getTemplate(key);
  const vars = documentVars(v, outstanding);
  const { bccSelf } = await fromAddress().catch(() => ({ bccSelf: null }));
  return {
    to: v.client?.emailTo ?? [],
    cc: v.client?.emailCc ?? [],
    bcc: bccSelf ? [bccSelf] : [],
    subject: renderTemplate(tpl.subject, vars),
    body: renderTemplate(tpl.body, vars),
    attachmentName: `${numberToFileName(v.document.number ?? 'document')}.pdf`,
    hasTimesheet: v.lines.some((l) => l.timesheet.length > 0),
    kind,
    templateKey: key,
  };
}

function timesheetCsv(v: Awaited<ReturnType<typeof documentView>>): string {
  const rows = ['Line,Resource,Date,Hours,Note'];
  v.lines.forEach((l, i) => {
    for (const t of l.timesheet) {
      const cells = [`${i + 1}. ${l.title}`, l.resourceName ?? '', t.workDate, t.hours, t.note ?? ''].map(
        (c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c),
      );
      rows.push(cells.join(','));
    }
  });
  return rows.join('\r\n') + '\r\n';
}

async function attachmentsFor(documentId: string, attachTimesheet: boolean): Promise<Attachment[]> {
  const { buf, name } = await getPdf(documentId);
  const out: Attachment[] = [{ filename: name, content: buf, contentType: 'application/pdf' }];
  if (attachTimesheet) {
    const v = await documentView(documentId);
    if (v.lines.some((l) => l.timesheet.length)) {
      out.push({
        filename: name.replace(/\.pdf$/, '-timesheet.csv'),
        content: Buffer.from(timesheetCsv(v)),
        contentType: 'text/csv',
      });
    }
  }
  return out;
}

/** Sends (or retries) one logged email. Returns the updated log row. */
export async function deliver(logId: string, attachTimesheet: boolean) {
  const [log] = await db.select().from(emailLog).where(eq(emailLog.id, logId));
  if (!log) throw new HttpError(404, 'Email not found');
  if (log.status === 'sent') return log;
  const attempts = log.attempts + 1;
  try {
    const { from, replyTo } = await fromAddress();
    const attachments = log.documentId ? await attachmentsFor(log.documentId, attachTimesheet) : [];
    const transport = await getTransport();
    const r = await transport.send({
      from,
      replyTo,
      to: log.to,
      cc: log.cc,
      bcc: log.bcc,
      subject: log.subject,
      text: log.body ?? '',
      attachments,
    });
    const [row] = await db
      .update(emailLog)
      .set({ status: 'sent', attempts, error: null, messageId: r.messageId, sentAt: new Date() })
      .where(eq(emailLog.id, logId))
      .returning();
    if (log.documentId) {
      const [d] = await db
        .select({ number: documents.number })
        .from(documents)
        .where(eq(documents.id, log.documentId));
      await logActivity(db, {
        entityType: 'document',
        entityId: log.documentId,
        action: log.kind === 'reminder' ? 'reminder' : 'email',
        summary: `${log.kind === 'reminder' ? 'Reminder for' : 'Emailed'} ${d?.number ?? ''} to ${log.to.join(', ')}${transport.name === 'file' ? ' (test mode: saved to outbox)' : ''}`,
      });
    }
    return row!;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const final = attempts >= MAX_ATTEMPTS + 1 || !enqueueRetry;
    const [row] = await db
      .update(emailLog)
      .set({ status: final ? 'failed' : 'queued', attempts, error: message })
      .where(eq(emailLog.id, logId))
      .returning();
    if (!final) await enqueueRetry!(logId, attachTimesheet);
    return row!;
  }
}

export type SendInput = {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  attachTimesheet?: boolean;
};

export async function sendDocumentEmail(documentId: string, input: SendInput, kind: 'document' | 'reminder') {
  const [d] = await db
    .select({ status: documents.status })
    .from(documents)
    .where(eq(documents.id, documentId));
  if (!d) throw new HttpError(404, 'Document not found');
  if (d.status === 'draft') throw conflict('Drafts cannot be emailed. Issue the document first.');
  if (input.to.length === 0)
    throw new HttpError(400, 'Add at least one recipient', { to: 'Add at least one recipient' });
  const [log] = await db
    .insert(emailLog)
    .values({
      documentId,
      kind,
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      subject: input.subject,
      body: input.body,
      status: 'queued',
    })
    .returning();
  return deliver(log!.id, Boolean(input.attachTimesheet));
}

/** True when a reminder for this invoice was already logged today (at most one per day). */
export async function remindedToday(documentId: string): Promise<boolean> {
  const r = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(emailLog)
    .where(
      and(
        eq(emailLog.documentId, documentId),
        eq(emailLog.kind, 'reminder'),
        sql`(${emailLog.createdAt} at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date`,
      ),
    );
  return (r[0]?.n ?? 0) > 0;
}

export async function sendTestEmail() {
  const { from, replyTo } = await fromAddress();
  const to = from.replace(/^.*<([^>]+)>$/, '$1');
  const transport = await getTransport();
  try {
    const r = await transport.send({
      from,
      replyTo,
      to: [to],
      subject: 'Billing app: test email',
      text: `This is a test email from the billing app, sent ${longDate(new Date().toISOString().slice(0, 10))}.\nIf you can read this, email sending works.`,
    });
    await db
      .insert(emailLog)
      .values({
        kind: 'test',
        to: [to],
        subject: 'Billing app: test email',
        status: 'sent',
        attempts: 1,
        messageId: r.messageId,
        sentAt: new Date(),
      });
    return transport.name === 'file'
      ? `Test mode (EMAIL_MODE=file): the message was written to ${r.location}`
      : `Sent to ${to}. Check the inbox. (Message-ID ${r.messageId})`;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new HttpError(502, `The mail server said: ${message}`);
  }
}
