import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Repeat } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, PageHeader } from '@/components/ui/card';

export default function DashboardPage() {
  const waiting = useQuery({
    queryKey: ['recurring-waiting'],
    queryFn: () => api.get<{ count: number }>('/api/recurring/waiting'),
  });
  return (
    <>
      <PageHeader title="Dashboard" description="Your billing at a glance." />
      {(waiting.data?.count ?? 0) > 0 && (
        <Card className="border-violet-200 bg-violet-50">
          <CardContent className="flex items-center gap-2 text-sm text-violet-900">
            <Repeat className="size-4" />
            <Link to="/documents?tab=drafts&recurring=true" className="font-medium hover:underline">
              {waiting.data!.count} recurring draft{waiting.data!.count > 1 ? 's' : ''} waiting for review
            </Link>
          </CardContent>
        </Card>
      )}
    </>
  );
}
