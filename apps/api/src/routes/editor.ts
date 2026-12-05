import type { FastifyInstance } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { bankAccounts, clients, currencies, services } from '../db/schema';
import { getCompany } from '../services/settings';
import { companySnapshot } from '../services/documents';

/** One request with everything the editor needs to start. */
export async function editorRoutes(app: FastifyInstance) {
  app.get('/api/editor/context', async () => {
    const company = await getCompany();
    const [banks, svc, curr, cl] = await Promise.all([
      db.select().from(bankAccounts).where(eq(bankAccounts.isActive, true)).orderBy(asc(bankAccounts.label)),
      db
        .select()
        .from(services)
        .where(eq(services.isActive, true))
        .orderBy(asc(services.sortOrder), asc(services.name)),
      db.select().from(currencies).where(eq(currencies.isActive, true)).orderBy(asc(currencies.code)),
      db
        .select({
          id: clients.id,
          displayName: clients.displayName,
          kind: clients.kind,
          gstin: clients.gstin,
          city: clients.city,
          countryCode: clients.countryCode,
        })
        .from(clients)
        .where(and(eq(clients.isActive, true)))
        .orderBy(asc(clients.displayName)),
    ]);
    return {
      company: company
        ? {
            ...companySnapshot(company),
            defaultTerms: company.defaultTerms,
            defaultNotes: company.defaultNotes,
            defaultPaymentTermsDays: company.defaultPaymentTermsDays,
            defaultGstRate: company.defaultGstRate,
            fyStartMonth: company.fyStartMonth,
          }
        : null,
      banks,
      services: svc,
      currencies: curr,
      clients: cl,
    };
  });
}
