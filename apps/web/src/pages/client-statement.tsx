import type { Client } from '@/lib/types';
import { Card, EmptyState } from '@/components/ui/card';

/** Statement of account — built in Phase 9 (Reports). */
export function StatementTab(_: { client: Client }) {
  return (
    <Card>
      <EmptyState>The statement of account arrives with the reports.</EmptyState>
    </Card>
  );
}
