import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { downloadCsv, useListState, type Paged } from '@/lib/list';
import { fmt } from '@/lib/money';
import { fmtDate } from '@/lib/utils';
import type { Project } from '@/lib/types';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Pagination, SortTH, Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ListToolbar } from '@/components/ListToolbar';
import { ProjectForm } from '@/components/forms/ProjectForm';

export default function ProjectsPage() {
  const list = useListState();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data } = useQuery({
    queryKey: ['projects', list.query],
    queryFn: () => api.get<Paged<Project>>(`/api/projects${list.query}`),
  });
  return (
    <>
      <PageHeader
        title="Projects"
        description="Projects per client, with PO numbers and milestones."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> New project
          </Button>
        }
      />
      <Card>
        <ListToolbar
          q={list.params.q}
          onSearch={(q) => list.set({ q })}
          placeholder="Search project, PO, client…"
          onExport={() => downloadCsv('/api/projects', list.params, 'projects.csv')}
        >
          <Select
            className="w-32"
            value={list.params.status ?? ''}
            onChange={(e) => list.set({ status: e.target.value })}
            aria-label="Status"
          >
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="closed">Closed</option>
          </Select>
        </ListToolbar>
        <Table>
          <THead>
            <tr>
              <SortTH label="Project" field="name" {...list} />
              <SortTH label="Client" field="client" {...list} />
              <TH>PO</TH>
              <SortTH label="Start" field="start" {...list} />
              <SortTH label="Status" field="status" {...list} />
              <TH className="text-right">Contract value</TH>
            </tr>
          </THead>
          <TBody>
            {data?.items.map((p) => (
              <TR key={p.id} className="cursor-pointer" onClick={() => navigate(`/projects/${p.id}`)}>
                <TD className="font-medium">
                  <Link
                    to={`/projects/${p.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:underline"
                  >
                    {p.name}
                  </Link>
                </TD>
                <TD>{p.clientName}</TD>
                <TD>{p.poNumber}</TD>
                <TD>{fmtDate(p.startDate)}</TD>
                <TD>{p.status === 'active' ? <Badge tone="green">active</Badge> : <Badge>closed</Badge>}</TD>
                <TD className="text-right tabular-nums">{fmt(p.contractValueMinor, p.currency)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {data && data.items.length === 0 && <EmptyState>No projects yet.</EmptyState>}
        {data && (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={list.onPage} />
        )}
      </Card>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent title="New project" className="max-w-2xl">
          <ProjectForm onDone={(p) => navigate(`/projects/${p.id}`)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
