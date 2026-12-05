import type { BankAccount, Currency, RateCard, Service, Client, Project, Milestone } from '@/lib/types';
import type { CompanySnap } from '@/components/paper/types';

export type EditorContextResponse = {
  company:
    | (CompanySnap & {
        defaultTerms: string | null;
        defaultNotes: string | null;
        defaultPaymentTermsDays: number;
        defaultGstRate: string;
        fyStartMonth: number;
      })
    | null;
  banks: BankAccount[];
  services: Service[];
  currencies: Currency[];
  clients: Array<{
    id: string;
    displayName: string;
    kind: 'domestic' | 'foreign';
    gstin: string | null;
    city: string | null;
    countryCode: string;
  }>;
};

export type ClientDetail = { client: Client; projects: Project[]; rateCards: RateCard[] };
export type ProjectDetail = { project: Project; client: Client; milestones: Milestone[] };
