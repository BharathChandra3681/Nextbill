import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export type Me = {
  user: { email: string; totpEnabled: boolean } | null;
  needsUser: boolean;
  setupComplete: boolean;
  emailMode: 'file' | 'smtp';
};

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api.get<Me>('/api/auth/me'), staleTime: 60_000 });
}
