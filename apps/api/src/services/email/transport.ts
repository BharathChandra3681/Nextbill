import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { env } from '../../env';
import { decryptSecret } from '../../lib/crypto';
import { getEmailSettings } from '../settings';

export type Attachment = { filename: string; content: Buffer; contentType?: string };
export type OutgoingEmail = {
  from: string;
  replyTo?: string | null;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  attachments?: Attachment[];
};

/** Swappable delivery: SMTP today, e.g. Microsoft Graph later, without touching the rest of the app. */
export interface EmailTransport {
  readonly name: string;
  send(msg: OutgoingEmail): Promise<{ messageId: string; location?: string }>;
}

/** Development safety: writes each email as an .eml file to storage/outbox and never sends it. */
export class FileTransport implements EmailTransport {
  readonly name = 'file';
  private mailer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  async send(msg: OutgoingEmail) {
    const info = await this.mailer.sendMail({ ...msg, replyTo: msg.replyTo ?? undefined });
    const dir = path.join(env.STORAGE_DIR, 'outbox');
    await fs.mkdir(dir, { recursive: true });
    const safe = msg.subject.replace(/[^\w.-]+/g, '_').slice(0, 60);
    const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}_${safe}.eml`);
    await fs.writeFile(file, info.message as Buffer);
    return { messageId: info.messageId, location: file };
  }
}

/** Real delivery through the company mailbox (GoDaddy Workspace: smtpout.secureserver.net:465 SSL). */
export class SmtpTransport implements EmailTransport {
  readonly name = 'smtp';
  constructor(
    private opts: { host: string; port: number; secure: boolean; user: string | null; pass: string | null },
  ) {}
  async send(msg: OutgoingEmail) {
    const t = nodemailer.createTransport({
      host: this.opts.host,
      port: this.opts.port,
      secure: this.opts.secure,
      requireTLS: !this.opts.secure,
      auth: this.opts.user ? { user: this.opts.user, pass: this.opts.pass ?? '' } : undefined,
      connectionTimeout: 20_000,
      greetingTimeout: 20_000,
      socketTimeout: 60_000,
    });
    const info = await t.sendMail({ ...msg, replyTo: msg.replyTo ?? undefined });
    return { messageId: info.messageId };
  }
}

export async function getTransport(): Promise<EmailTransport> {
  if (env.EMAIL_MODE !== 'smtp') return new FileTransport();
  const s = await getEmailSettings();
  return new SmtpTransport({
    host: s.smtpHost,
    port: s.smtpPort,
    secure: s.smtpSecure,
    user: s.smtpUser,
    pass: s.smtpPasswordEnc ? decryptSecret(s.smtpPasswordEnc) : null,
  });
}

export async function fromAddress(): Promise<{
  from: string;
  replyTo: string | null;
  bccSelf: string | null;
}> {
  const s = await getEmailSettings();
  if (!s.fromEmail) throw new Error('Set the "From email" in Settings → Email first');
  const name = (s.fromName ?? '').replace(/["\\]/g, '');
  return {
    from: name ? `"${name}" <${s.fromEmail}>` : s.fromEmail,
    replyTo: s.replyTo,
    bccSelf: s.bccSelf ? s.fromEmail : null,
  };
}
