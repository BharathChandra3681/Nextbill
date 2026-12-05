import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { uuid } from '@billing/shared';
import { HttpError, parse } from '../lib/errors';
import { consumePrintToken } from '../services/print-token';
import { documentView } from '../services/documents';
import { readStorageDataUrl } from './files';

/** Data for the print-only route. Authorised by a signed, 60-second, single-use token instead of a session. */
export async function printRoutes(app: FastifyInstance) {
  app.get('/api/print/documents/:id', async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const { token } = parse(z.object({ token: z.string().min(10) }), req.query);
    if (!consumePrintToken(token, 'documents', id)) throw new HttpError(403, 'This print link has expired');
    const view = await documentView(id);
    return {
      ...view,
      logoDataUrl: await readStorageDataUrl(view.company?.logoPath),
      signatureDataUrl: await readStorageDataUrl(view.company?.signaturePath),
    };
  });
}
