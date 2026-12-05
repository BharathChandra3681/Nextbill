import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { errorText } from '@/lib/form';
import { fmtDateTime } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

type Status = {
  lastBackupAt: string | null;
  lastBackupFile: string | null;
  folder: string;
  passphraseSet: boolean;
  backups: Array<{ name: string; bytes: number; at: string }>;
};

export function BackupSettings() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['backup'], queryFn: () => api.get<Status>('/api/backup') });
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ file: string }>('/api/backup/run');
      toast.success(`Backup written: ${r.file}`);
      await qc.invalidateQueries({ queryKey: ['backup'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  if (!data) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Backup</CardTitle>
        <Button onClick={run} disabled={busy || !data.passphraseSet}>
          {busy ? 'Backing up…' : 'Run backup now'}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!data.passphraseSet && (
          <p className="rounded-md bg-red-50 p-3 text-red-700">
            Set BACKUP_PASSPHRASE (at least 12 characters) in .env to enable backups.
          </p>
        )}
        <dl className="grid grid-cols-[10rem_1fr] gap-y-1.5">
          <dt className="text-slate-500">Last successful backup</dt>
          <dd>
            {data.lastBackupAt ? `${fmtDateTime(data.lastBackupAt)} — ${data.lastBackupFile}` : 'Never'}
          </dd>
          <dt className="text-slate-500">Folder</dt>
          <dd className="font-mono text-xs break-all">{data.folder}</dd>
          <dt className="text-slate-500">Schedule</dt>
          <dd>Every night at 02:00 (server time); the 30 most recent are kept.</dd>
        </dl>
        <p className="text-xs text-slate-500">
          Each backup is one AES-256-GCM encrypted file with a pg_dump of the database and every stored file
          (logo, signature, issued PDFs). Keep BACKUP_PASSPHRASE somewhere safe outside the server — without
          it a backup cannot be restored. Restore with <code>pnpm restore &lt;file&gt;</code> into an empty
          database. Copy backups off this machine regularly.
        </p>
        {data.backups.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {data.backups.slice(0, 10).map((b) => (
              <li key={b.name} className="flex justify-between px-3 py-1.5 text-xs">
                <span className="font-mono">{b.name}</span>
                <span className="text-slate-500">{(b.bytes / 1024 / 1024).toFixed(2)} MB</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
