import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { countryName, formatQty, UNIT_LABELS } from '@billing/shared';
import { api } from '@/lib/api';
import { fmt } from '@/lib/money';
import { errorText } from '@/lib/form';
import type { Client, Project, RateCard } from '@/lib/types';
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
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { TabBar } from '@/components/ui/tabs';
import { ClientForm } from '@/components/forms/ClientForm';
import { ProjectForm } from '@/components/forms/ProjectForm';
import { RateCardForm } from '@/components/forms/RateCardForm';
import { clientTabs, type ClientTab } from './client-tabs';

type Detail = { client: Client; projects: Project[]; rateCards: RateCard[] };

export default function ClientDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const [tab, setTab] = useState<ClientTab>('overview');
  const [editing, setEditing] = useState(false);
  const [projectDialog, setProjectDialog] = useState(false);
  const [rateCard, setRateCard] = useState<RateCard | 'new' | null>(null);
  const { data } = useQuery({
    queryKey: ['client', id],
    queryFn: () => api.get<Detail>(`/api/clients/${id}`),
  });
  if (!data) return null;
  const { client, projects, rateCards } = data;

  const archive = async () => {
    try {
      await api.post(`/api/clients/${id}/archive`, { active: !client.isActive });
      await qc.invalidateQueries({ queryKey: ['client', id] });
      toast.success(client.isActive ? 'Client archived' : 'Client restored');
    } catch (err) {
      toast.error(errorText(err));
    }
  };
  const deleteRateCard = async (rc: RateCard) => {
    if (!confirm(`Delete rate card "${rc.roleName}"?`)) return;
    try {
      await api.del(`/api/rate-cards/${rc.id}`);
      await qc.invalidateQueries({ queryKey: ['client', id] });
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  const TabExtra = clientTabs.find((t) => t.value === tab)?.Component;

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            {client.displayName}
            {client.kind === 'domestic' ? (
              <Badge tone="blue">Indian</Badge>
            ) : (
              <Badge tone="violet">Foreign</Badge>
            )}
            {!client.isActive && <Badge>archived</Badge>}
          </span>
        }
        description={[
          client.city,
          client.kind === 'domestic' ? client.stateName : countryName(client.countryCode),
        ]
          .filter(Boolean)
          .join(', ')}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <Button variant="outline" onClick={archive}>
              {client.isActive ? 'Archive' : 'Restore'}
            </Button>
            <Button asChild>
              <Link to={`/documents/new?type=invoice&clientId=${client.id}`}>
                <Plus /> New invoice
              </Link>
            </Button>
          </>
        }
      />
      <TabBar
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'projects', label: 'Projects', count: projects.length },
          { value: 'rates', label: 'Rate card', count: rateCards.length },
          ...clientTabs.map((t) => ({ value: t.value, label: t.label })),
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[9rem_1fr] gap-y-2 text-sm">
                <dt className="text-slate-500">Legal name</dt>
                <dd>{client.legalName ?? client.displayName}</dd>
                {client.kind === 'domestic' ? (
                  <>
                    <dt className="text-slate-500">GSTIN</dt>
                    <dd className="font-mono">
                      {client.gstin ?? <span className="text-amber-700">Unregistered (B2C)</span>}
                    </dd>
                    <dt className="text-slate-500">PAN</dt>
                    <dd className="font-mono">{client.pan}</dd>
                  </>
                ) : (
                  <>
                    <dt className="text-slate-500">Tax ID</dt>
                    <dd>{client.taxId}</dd>
                  </>
                )}
                <dt className="text-slate-500">Address</dt>
                <dd className="whitespace-pre-line">
                  {[
                    client.addressLine1,
                    client.addressLine2,
                    [client.city, client.postalCode].filter(Boolean).join(' '),
                    client.stateName,
                    countryName(client.countryCode),
                  ]
                    .filter(Boolean)
                    .join('\n')}
                </dd>
                <dt className="text-slate-500">Currency</dt>
                <dd>{client.defaultCurrency}</dd>
                <dt className="text-slate-500">Payment terms</dt>
                <dd>
                  {client.paymentTermsDays !== null ? `${client.paymentTermsDays} days` : 'Company default'}
                </dd>
                <dt className="text-slate-500">Reminders</dt>
                <dd>{client.remindersEnabled ? 'On' : 'Off'}</dd>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Contact</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[9rem_1fr] gap-y-2 text-sm">
                <dt className="text-slate-500">Contact</dt>
                <dd>{client.contactName}</dd>
                <dt className="text-slate-500">Email to</dt>
                <dd>{client.emailTo.join(', ')}</dd>
                <dt className="text-slate-500">Email cc</dt>
                <dd>{client.emailCc.join(', ')}</dd>
                <dt className="text-slate-500">Phone</dt>
                <dd>{client.phone}</dd>
                <dt className="text-slate-500">Notes</dt>
                <dd className="whitespace-pre-line">{client.notes}</dd>
              </dl>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'projects' && (
        <Card>
          <CardHeader>
            <CardTitle>Projects</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setProjectDialog(true)}>
              <Plus /> New project
            </Button>
          </CardHeader>
          <Table>
            <THead>
              <tr>
                <TH>Project</TH>
                <TH>PO</TH>
                <TH>Status</TH>
                <TH>Currency</TH>
                <TH className="text-right">Contract value</TH>
              </tr>
            </THead>
            <TBody>
              {projects.map((p) => (
                <TR key={p.id}>
                  <TD>
                    <Link className="font-medium hover:underline" to={`/projects/${p.id}`}>
                      {p.name}
                    </Link>
                  </TD>
                  <TD>{p.poNumber}</TD>
                  <TD>
                    {p.status === 'active' ? <Badge tone="green">active</Badge> : <Badge>closed</Badge>}
                  </TD>
                  <TD>{p.currency}</TD>
                  <TD className="text-right tabular-nums">{fmt(p.contractValueMinor, p.currency)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {projects.length === 0 && <EmptyState>No projects for this client yet.</EmptyState>}
        </Card>
      )}

      {tab === 'rates' && (
        <Card>
          <CardHeader>
            <CardTitle>Rate card (staff augmentation)</CardTitle>
            <Button size="sm" variant="outline" onClick={() => setRateCard('new')}>
              <Plus /> Add role
            </Button>
          </CardHeader>
          <Table>
            <THead>
              <tr>
                <TH>Role</TH>
                <TH>Project</TH>
                <TH>Unit</TH>
                <TH className="text-right">Rate</TH>
                <TH className="text-right">Overtime</TH>
                <TH className="text-right">Cap / period</TH>
                <TH>Valid</TH>
                <TH />
              </tr>
            </THead>
            <TBody>
              {rateCards.map((rc) => (
                <TR key={rc.id}>
                  <TD className="font-medium">{rc.roleName}</TD>
                  <TD>{rc.projectName ?? <span className="text-slate-400">All</span>}</TD>
                  <TD>{UNIT_LABELS[rc.unit]}</TD>
                  <TD className="text-right tabular-nums">{fmt(rc.rateMinor, rc.currency)}</TD>
                  <TD className="text-right tabular-nums">{fmt(rc.overtimeRateMinor, rc.currency)}</TD>
                  <TD className="text-right">{formatQty(rc.maxUnitsPerPeriod)}</TD>
                  <TD className="text-xs text-slate-500">
                    {[rc.validFrom, rc.validTo].filter(Boolean).join(' → ')}
                  </TD>
                  <TD className="text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" onClick={() => setRateCard(rc)} aria-label="Edit">
                      <Pencil />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteRateCard(rc)}
                      aria-label="Delete"
                    >
                      <Trash2 />
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {rateCards.length === 0 && (
            <EmptyState>
              No roles yet. Add the roles you provide to this client, e.g. Technical Lead at $45/hour.
            </EmptyState>
          )}
        </Card>
      )}

      {TabExtra && <TabExtra client={client} />}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent title="Edit client" className="max-w-2xl">
          <ClientForm client={client} onDone={() => setEditing(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={projectDialog} onOpenChange={setProjectDialog}>
        <DialogContent title="New project" className="max-w-2xl">
          <ProjectForm clientId={client.id} onDone={() => setProjectDialog(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={rateCard !== null} onOpenChange={(o) => !o && setRateCard(null)}>
        <DialogContent title={rateCard === 'new' ? 'Add role' : 'Edit role'} className="max-w-2xl">
          {rateCard !== null && (
            <RateCardForm
              rateCard={rateCard === 'new' ? null : rateCard}
              clientId={client.id}
              currency={client.defaultCurrency}
              projects={projects}
              onDone={() => setRateCard(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
