import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { BankAccount, Company, Currency, EmailSettings } from './types';

export const useCompany = () =>
  useQuery({ queryKey: ['company'], queryFn: () => api.get<Company | null>('/api/settings/company') });
export const useBankAccounts = () =>
  useQuery({ queryKey: ['bank-accounts'], queryFn: () => api.get<BankAccount[]>('/api/bank-accounts') });
export const useCurrencies = () =>
  useQuery({
    queryKey: ['currencies'],
    queryFn: () => api.get<Currency[]>('/api/currencies'),
    staleTime: 300_000,
  });
export const useEmailSettings = () =>
  useQuery({ queryKey: ['email-settings'], queryFn: () => api.get<EmailSettings>('/api/settings/email') });
