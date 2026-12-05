import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Controller } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Decimal, milestoneSchema, roundMinor } from '@billing/shared';
import { api } from '@/lib/api';
import { fmt } from '@/lib/money';
import { applyServerErrors, errorText, useZodForm } from '@/lib/form';
import { fmtDate } from '@/lib/utils';
import type { Client, Milestone, Project } from '@/lib/types';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ProjectForm } from '@/components/forms/ProjectForm';
import { MoneyInput } from '@/components/MoneyInput';
import { projectExtras } from './project-extras';

type Detail = { project: Project; client: Client; milestones: Milestone[] };

export function milestoneAmount(
  m: Pick<Milestone, 'amountMinor' | 'percent'>,
  contract: number | null,
): number | null {
  if (m.amountMinor !== null) return m.amountMinor;
  if (m.percent && contract) return roundMinor(new Decimal(contract).mul(m.percent).div(100));
  return null;
}

export default function ProjectDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [ms, setMs] = useState<Milestone | 'new' | null>(null);
  const { data } = useQuery({
    queryKey: ['project', id],
    queryFn: () => api.get<Detail>(`/api/projects/${id}`),
  });
  if (!data) return null;
  const { project, client, milestones } = data;

  const remove = async (m: Milestone) => {
    if (!confirm(`Delete milestone "${m.name}"?`)) return;
    try {
      await api.del(`/api/milestones/${m.id}`);
      await qc.invalidateQueries({ queryKey: ['project', id] });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <>
      <PageHeader
        title={project.name}
        description={
          <>
            <Link to={`/clients/${client.id}`} className="hover:underline">
              {client.displayName}
            </Link>
            {project.poNumber && ` · PO ${project.poNumber}`}
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <Button asChild>
              <Link to={`/documents/new?type=invoice&clientId=${client.id}&projectId=${project.id}`}>
                <Plus /> New invoice
              </Link>
            </Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Project</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
              <dt className="text-slate-500">Status</dt>
              <dd>
                {project.status === 'active' ? <Badge tone="green">active</Badge> : <Badge>closed</Badge>}
              </dd>
              <dt className="text-slate-500">Code</dt>
              <dd>{project.code}</dd>
              <dt className="text-slate-500">Dates</dt>
              <dd>{[fmtDate(project.startDate), fmtDate(project.endDate)].filter(Boolean).join(' → ')}</dd>
              <dt className="text-slate-500">Currency</dt>
              <dd>{project.currency}</dd>
              <dt className="text-slate-500">Contract value</dt>
              <dd className="tabular-nums">{fmt(project.contractValueMinor, project.currency)}</dd>
              <dt className="text-slate-500">Notes</dt>
              <dd className="whitespace-pre-line">{project.notes}</dd>
            </dl>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Milestones</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setMs('new')}>
              <Plus /> Add milestone
            </Button>
          </CardHeader>
          <Table>
            <THead>
              <tr>
                <TH>#</TH>
                <TH>Milestone</TH>
                <TH className="text-right">%</TH>
                <TH className="text-right">Amount</TH>
                <TH>Status</TH>
                <TH />
              </tr>
            </THead>
            <TBody>
              {milestones.map((m, i) => (
                <TR key={m.id}>
                  <TD>{i + 1}</TD>
                  <TD className="font-medium">{m.name}</TD>
                  <TD className="text-right">{m.percent ? `${Number(m.percent)}%` : ''}</TD>
                  <TD className="text-right tabular-nums">
                    {fmt(milestoneAmount(m, project.contractValueMinor), project.currency)}
                  </TD>
                  <TD>
                    {m.status === 'invoiced' ? (
                      m.invoicedDocumentId ? (
                        <Link to={`/documents/${m.invoicedDocumentId}`}>
                          <Badge tone="green">invoiced</Badge>
                        </Link>
                      ) : (
                        <Badge tone="green">invoiced</Badge>
                      )
                    ) : (
                      <Badge tone="amber">pending</Badge>
                    )}
                  </TD>
                  <TD className="text-right whitespace-nowrap">
                    {m.status === 'pending' && (
                      <>
                        <Button size="icon" variant="ghost" onClick={() => setMs(m)} aria-label="Edit">
                          <Pencil />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => remove(m)} aria-label="Delete">
                          <Trash2 />
                        </Button>
                      </>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {milestones.length === 0 && (
            <EmptyState>Add milestones for fixed-price billing, e.g. "UAT sign-off — 40%".</EmptyState>
          )}
        </Card>
      </div>
      {projectExtras.map((X, i) => (
        <X key={i} project={project} />
      ))}
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent title="Edit project" className="max-w-2xl">
          <ProjectForm project={project} onDone={() => setEditing(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={ms !== null} onOpenChange={(o) => !o && setMs(null)}>
        <DialogContent title={ms === 'new' ? 'Add milestone' : 'Edit milestone'}>
          {ms !== null && (
            <MilestoneForm
              projectId={project.id}
              milestone={ms === 'new' ? null : ms}
              symbol={project.currency}
              onDone={() => setMs(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function MilestoneForm({
  projectId,
  milestone,
  symbol,
  onDone,
}: {
  projectId: string;
  milestone: Milestone | null;
  symbol: string;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const form = useZodForm(milestoneSchema, {
    name: milestone?.name ?? '',
    amountMinor: milestone?.amountMinor ?? null,
    percent: milestone?.percent ?? null,
    sortOrder: milestone?.sortOrder ?? 0,
  });
  const { register, handleSubmit, formState, control } = form;
  const e = formState.errors;
  const onSubmit = handleSubmit(async (values) => {
    try {
      if (milestone) await api.put(`/api/milestones/${milestone.id}`, values);
      else await api.post(`/api/projects/${projectId}/milestones`, values);
      await qc.invalidateQueries({ queryKey: ['project', projectId] });
      onDone();
    } catch (err) {
      applyServerErrors(form, err);
    }
  });
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field label="Name" error={e.name?.message}>
        <Input {...register('name')} autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount" error={e.amountMinor?.message}>
          <Controller
            control={control}
            name="amountMinor"
            render={({ field }) => (
              <MoneyInput value={field.value} onChange={field.onChange} placeholder={symbol} />
            )}
          />
        </Field>
        <Field label="or % of contract" error={e.percent?.message}>
          <Input {...register('percent', { setValueAs: (v) => (v ? v : null) })} inputMode="decimal" />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={formState.isSubmitting}>
          Save
        </Button>
      </div>
    </form>
  );
}
