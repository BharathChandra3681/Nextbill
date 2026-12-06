import { Decimal, formatMoney, roundMinor, KNOWN_CURRENCIES } from '@billing/shared';
import type { Option } from '@/components/paper/Autocomplete';
import type { PaperDoc, PaperLine } from '@/components/paper/types';
import type { Milestone, Project, RateCard, Service } from '@/lib/types';
import { previousMonth } from './defaults';
import { todayIso } from '@/lib/utils';

export function milestoneAmount(
  m: Pick<Milestone, 'amountMinor' | 'percent'>,
  contract: number | null | undefined,
): number | null {
  if (m.amountMinor !== null) return m.amountMinor;
  if (m.percent && contract) return roundMinor(new Decimal(contract).mul(m.percent).div(100));
  return null;
}

export function milestoneLabel(m: Milestone, all: Milestone[]): string {
  const i = all.findIndex((x) => x.id === m.id);
  const pct = m.percent ? ` (${Number(m.percent)}%)` : '';
  return `Milestone ${i + 1} of ${all.length}: ${m.name}${pct}`;
}

export function buildLineOptions(
  doc: PaperDoc,
  services: Service[],
  rateCards: RateCard[],
  milestones: Milestone[],
  project: Project | null,
): Option[] {
  const cur = (code: string) => KNOWN_CURRENCIES[code] ?? { code, symbol: code + ' ', minorDigits: 2 };
  const rc = rateCards
    .filter((r) => !r.projectId || r.projectId === doc.projectId)
    .map((r) => ({
      id: `rc:${r.id}`,
      label: r.roleName,
      sub: `${formatMoney(r.rateMinor, cur(r.currency))} / ${r.unit}${r.projectName ? ` · ${r.projectName}` : ''}`,
      group: 'Rate card',
    }));
  const ms = milestones
    .filter((m) => m.status === 'pending')
    .map((m) => {
      const amt = milestoneAmount(m, project?.contractValueMinor);
      return {
        id: `ms:${m.id}`,
        label: milestoneLabel(m, milestones),
        sub: amt !== null ? formatMoney(amt, cur(project?.currency ?? doc.currency)) : '',
        group: 'Milestones',
      };
    });
  const svc = services.map((s) => ({
    id: `svc:${s.id}`,
    label: s.name,
    sub: [s.sacCode ? `SAC ${s.sacCode}` : 'no SAC', `${Number(s.gstRate)}% GST`, s.defaultUnit].join(' · '),
    group: 'Services',
  }));
  return [...rc, ...ms, ...svc];
}

/** Fills a line from a picked service, rate-card role or milestone. */
export function applyOption(
  line: PaperLine,
  optionId: string,
  doc: PaperDoc,
  data: {
    services: Service[];
    rateCards: RateCard[];
    milestones: Milestone[];
    project: Project | null;
    defaultGst: string;
  },
): PaperLine {
  const [kind, id] = optionId.split(':') as [string, string];
  if (kind === 'svc') {
    const s = data.services.find((x) => x.id === id);
    if (!s) return line;
    const reimb = s.lineKind === 'reimbursement';
    return {
      ...line,
      lineKind: s.lineKind === 'milestone' ? 'service' : s.lineKind,
      serviceId: s.id,
      rateCardId: null,
      title: s.name,
      details: line.details || s.description || '',
      sacCode: s.sacCode ?? '',
      unit: s.defaultUnit,
      gstRate: reimb ? '0.00' : s.gstRate,
      isTaxable: !reimb,
      rateMinor:
        s.defaultRateMinor && s.defaultCurrency === doc.currency ? s.defaultRateMinor : line.rateMinor,
      quantity:
        line.quantity ||
        (s.defaultUnit === 'fixed' || s.defaultUnit === 'month' || s.defaultUnit === 'item' ? '1' : ''),
    };
  }
  if (kind === 'rc') {
    const r = data.rateCards.find((x) => x.id === id);
    if (!r) return line;
    const period =
      doc.periodStart && doc.periodEnd
        ? { start: doc.periodStart, end: doc.periodEnd }
        : previousMonth(doc.issueDate ?? todayIso());
    return {
      ...line,
      lineKind: 'staff_aug',
      rateCardId: r.id,
      serviceId: r.serviceId,
      title: r.roleName,
      roleName: r.roleName,
      sacCode: r.sacCode ?? line.sacCode ?? '',
      gstRate: r.gstRate ?? data.defaultGst,
      isTaxable: true,
      unit: r.unit,
      rateMinor: r.rateMinor,
      otRateMinor: r.unit === 'fixed' ? null : r.overtimeRateMinor,
      ...(r.unit === 'fixed' ? { quantity: '1', otQuantity: '', deductionQuantity: '', timesheet: [] } : {}),
      periodStart: line.periodStart ?? period.start,
      periodEnd: line.periodEnd ?? period.end,
    };
  }
  if (kind === 'ms') {
    const m = data.milestones.find((x) => x.id === id);
    if (!m) return line;
    const dev = data.services.find((s) => s.sacCode === '998314') ?? data.services[0];
    return {
      ...line,
      lineKind: 'milestone',
      milestoneId: m.id,
      serviceId: dev?.id ?? null,
      title: milestoneLabel(m, data.milestones),
      sacCode: line.sacCode || dev?.sacCode || '',
      gstRate: dev?.gstRate ?? data.defaultGst,
      isTaxable: true,
      quantity: '1',
      unit: 'fixed',
      rateMinor: milestoneAmount(m, data.project?.contractValueMinor) ?? 0,
    };
  }
  return line;
}
