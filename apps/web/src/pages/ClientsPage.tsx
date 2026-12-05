import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { countryName } from '@billing/shared';
import { api } from '@/lib/api';
import { downloadCsv, useListState, type Paged } from '@/lib/list';
import type { Client } from '@/lib/types';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Pagination, SortTH, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ListToolbar } from '@/components/ListToolbar';
import { ClientForm } from '@/components/forms/ClientForm';

export default function ClientsPage() {
  const list = useListState();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data } = useQuery({
    queryKey: ['clients', list.query],
    queryFn: () => api.get<Paged<Client>>(`/api/clients${list.query}`),
  });

  return (
    <>
      <PageHeader
        title="Clients"
        description="Indian and foreign clients you bill."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> New client
          </Button>
        }
      />
      <Card>
        <ListToolbar
          q={list.params.q}
          onSearch={(q) => list.set({ q })}
          placeholder="Search name, GSTIN, city…"
          onExport={() => downloadCsv('/api/clients', list.params, 'clients.csv')}
        >
          <Select
            className="w-36"
            value={list.params.kind ?? ''}
            onChange={(e) => list.set({ kind: e.target.value })}
            aria-label="Type"
          >
            <option value="">All types</option>
            <option value="domestic">Indian</option>
            <option value="foreign">Foreign</option>
          </Select>
          <Select
            className="w-32"
            value={list.params.status ?? ''}
            onChange={(e) => list.set({ status: e.target.value })}
            aria-label="Status"
          >
            <option value="">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </Select>
        </ListToolbar>
        <Table>
          <THead>
            <tr>
              <SortTH label="Name" field="name" {...list} />
              <SortTH label="Type" field="kind" {...list} />
              <TH>GSTIN / Tax ID</TH>
              <SortTH label="City" field="city" {...list} />
              <TH>Country</TH>
              <SortTH label="Currency" field="currency" {...list} />
              <TH>Email</TH>
            </tr>
          </THead>
          <TBody>
            {data?.items.map((c) => (
              <TR key={c.id} className="cursor-pointer" onClick={() => navigate(`/clients/${c.id}`)}>
                <TD className="font-medium">
                  <Link
                    to={`/clients/${c.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:underline"
                  >
                    {c.displayName}
                  </Link>
                  {!c.isActive && <Badge className="ml-2">archived</Badge>}
                </TD>
                <TD>
                  {c.kind === 'domestic' ? (
                    <Badge tone="blue">Indian</Badge>
                  ) : (
                    <Badge tone="violet">Foreign</Badge>
                  )}
                </TD>
                <TD className="font-mono text-xs">
                  {c.gstin ?? c.taxId ?? <span className="text-slate-400">—</span>}
                </TD>
                <TD>{c.city}</TD>
                <TD>{countryName(c.countryCode)}</TD>
                <TD>{c.defaultCurrency}</TD>
                <TD className="max-w-48 truncate text-slate-500">{c.emailTo.join(', ')}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data && data.items.length === 0 && (
          <EmptyState>No clients yet. Add your first client to start billing.</EmptyState>
        )}
        {data && (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={list.onPage} />
        )}
      </Card>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent title="New client" className="max-w-2xl">
          <ClientForm onDone={(c) => navigate(`/clients/${c.id}`)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
