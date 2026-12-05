import { Badge } from './ui/card';

export function StatusChips({
  status,
  paymentStatus,
  overdue,
  docType,
}: {
  status: string;
  paymentStatus: string;
  overdue?: boolean;
  docType: string;
}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status === 'draft' && <Badge>draft</Badge>}
      {status === 'cancelled' && <Badge tone="red">cancelled</Badge>}
      {status === 'issued' && docType !== 'invoice' && <Badge tone="blue">issued</Badge>}
      {status === 'issued' && docType === 'invoice' && (
        <>
          {paymentStatus === 'paid' && <Badge tone="green">paid</Badge>}
          {paymentStatus === 'partial' && <Badge tone="amber">partial</Badge>}
          {paymentStatus === 'unpaid' && !overdue && <Badge>unpaid</Badge>}
          {overdue && <Badge tone="red">overdue</Badge>}
        </>
      )}
    </span>
  );
}
