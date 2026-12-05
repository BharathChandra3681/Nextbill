import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { z } from 'zod';
import { env } from '../env';
import { HttpError, parse } from '../lib/errors';
import { db } from '../db/client';
import { logActivity } from '../services/activity';
import { getCompany, upsertCompany } from '../services/settings';

const kindParam = z.object({ kind: z.enum(['logo', 'signature']) });
const ALLOWED = new Set(['image/png', 'image/jpeg']);
export const MAX_UPLOAD_BYTES = 1024 * 1024;

/** Re-encodes an uploaded PNG/JPEG to PNG (strips metadata, rejects anything else, e.g. SVG). */
export async function reencodeImage(buf: Buffer): Promise<Buffer> {
  const meta = await sharp(buf).metadata();
  if (meta.format !== 'png' && meta.format !== 'jpeg')
    throw new HttpError(400, 'Only PNG or JPEG images are allowed');
  return sharp(buf)
    .rotate()
    .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer();
}

export async function fileRoutes(app: FastifyInstance) {
  app.post('/api/files/:kind', async (req) => {
    const { kind } = parse(kindParam, req.params);
    const file = await req.file();
    if (!file) throw new HttpError(400, 'Choose a file to upload');
    if (!ALLOWED.has(file.mimetype)) throw new HttpError(400, 'Only PNG or JPEG images are allowed');
    const buf = await file.toBuffer().catch(() => {
      throw new HttpError(400, 'The image must be at most 1 MB');
    });
    if (file.file.truncated || buf.length > MAX_UPLOAD_BYTES)
      throw new HttpError(400, 'The image must be at most 1 MB');
    const png = await reencodeImage(buf);
    const rel = `${kind}.png`;
    await fs.mkdir(env.STORAGE_DIR, { recursive: true });
    await fs.writeFile(path.join(env.STORAGE_DIR, rel), png);
    await upsertCompany(kind === 'logo' ? { logoPath: rel } : { signaturePath: rel });
    await logActivity(db, {
      entityType: 'settings',
      action: 'upload',
      summary: `${kind === 'logo' ? 'Logo' : 'Signature'} uploaded`,
    });
    return { ok: true };
  });

  app.delete('/api/files/:kind', async (req) => {
    const { kind } = parse(kindParam, req.params);
    await upsertCompany(kind === 'logo' ? { logoPath: null } : { signaturePath: null });
    await logActivity(db, {
      entityType: 'settings',
      action: 'remove',
      summary: `${kind === 'logo' ? 'Logo' : 'Signature'} removed`,
    });
    return { ok: true };
  });

  app.get('/api/files/:kind', async (req, reply) => {
    const { kind } = parse(kindParam, req.params);
    const company = await getCompany();
    const rel = kind === 'logo' ? company?.logoPath : company?.signaturePath;
    if (!rel) throw new HttpError(404, 'No image');
    const buf = await fs.readFile(path.join(env.STORAGE_DIR, rel)).catch(() => null);
    if (!buf) throw new HttpError(404, 'No image');
    return reply.header('cache-control', 'no-cache').type('image/png').send(buf);
  });
}

export async function readStorageDataUrl(rel: string | null | undefined): Promise<string | null> {
  if (!rel) return null;
  const buf = await fs.readFile(path.join(env.STORAGE_DIR, rel)).catch(() => null);
  return buf ? `data:image/png;base64,${buf.toString('base64')}` : null;
}
