import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { documentDraftSchema, DOC_LABELS, uuid } from '@billing/shared';
import { db } from '../db/client';
import { parse } from '../lib/errors';
import { logActivity } from '../services/activity';
import { deleteDraft, documentView, saveDraft } from '../services/documents';

const idParam = z.object({ id: uuid });

export async function documentRoutes(app: FastifyInstance) {
  app.post('/api/documents', async (req) => {
    const draft = parse(documentDraftSchema, req.body);
    const id = await db.transaction(async (tx) => {
      const newId = await saveDraft(tx, null, draft);
      await logActivity(tx, {
        entityType: 'document',
        entityId: newId,
        action: 'create',
        summary: `${DOC_LABELS[draft.docType]} draft created`,
      });
      return newId;
    });
    return documentView(id);
  });

  app.get('/api/documents/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    return documentView(id);
  });

  app.put('/api/documents/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const draft = parse(documentDraftSchema, req.body);
    await db.transaction((tx) => saveDraft(tx, id, draft));
    return documentView(id);
  });

  app.delete('/api/documents/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const doc = await db.transaction(async (tx) => {
      const d = await deleteDraft(id, tx);
      await logActivity(tx, {
        entityType: 'document',
        entityId: id,
        action: 'delete',
        summary: `${DOC_LABELS[d.docType]} draft deleted`,
      });
      return d;
    });
    return { ok: true, id: doc.id };
  });
}
