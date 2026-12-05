import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { useBankAccounts, useCurrencies } from '@/lib/queries';
import type { BankAccount } from '@/lib/types';
import { Badge, Card, CardHeader, CardTitle, EmptyState } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { BankAccountForm } from '@/components/forms/BankAccountForm';

export function BankSettings() {
  const banks = useBankAccounts();
  const currencies = useCurrencies();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<BankAccount | 'new' | null>(null);
  const deactivate = async (b: BankAccount) => {
    if (!confirm(`Deactivate "${b.label}"? Existing documents keep their printed bank details.`)) return;
    await api.del(`/api/bank-accounts/${b.id}`);
    await qc.invalidateQueries({ queryKey: ['bank-accounts'] });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Bank accounts</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
          <Plus /> Add account
        </Button>
      </CardHeader>
      <Table>
        <THead>
          <tr>
            <TH>Label</TH>
            <TH>Bank</TH>
            <TH>Account</TH>
            <TH>IFSC / SWIFT</TH>
            <TH>Currency</TH>
            <TH />
          </tr>
        </THead>
        <TBody>
          {banks.data?.map((b) => (
            <TR key={b.id} className={b.isActive ? '' : 'opacity-50'}>
              <TD className="font-medium">
                {b.label} {b.isDefaultForCurrency && <Badge tone="green">default</Badge>}{' '}
                {!b.isActive && <Badge>inactive</Badge>}
              </TD>
              <TD>{b.bankName}</TD>
              <TD className="font-mono text-xs">{b.accountNumber}</TD>
              <TD className="font-mono text-xs">{[b.ifsc, b.swift].filter(Boolean).join(' / ')}</TD>
              <TD>{b.currency}</TD>
              <TD className="text-right whitespace-nowrap">
                <Button size="icon" variant="ghost" onClick={() => setEditing(b)} aria-label="Edit">
                  <Pencil />
                </Button>
                {b.isActive && (
                  <Button size="sm" variant="ghost" onClick={() => deactivate(b)}>
                    Deactivate
                  </Button>
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      {banks.data?.length === 0 && <EmptyState>No bank accounts.</EmptyState>}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent
          title={editing === 'new' ? 'Add bank account' : 'Edit bank account'}
          className="max-w-2xl"
        >
          {editing !== null && (
            <BankAccountForm
              account={editing === 'new' ? null : editing}
              currencies={currencies.data?.filter((c) => c.isActive).map((c) => c.code)}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
