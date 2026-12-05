import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Briefcase,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/documents', label: 'Bills', icon: FileText },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/projects', label: 'Projects', icon: Briefcase },
  { to: '/payments', label: 'Payments', icon: Wallet },
  { to: '/services', label: 'Services', icon: Package },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/activity', label: 'Activity', icon: Activity },
];

export function Layout() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const logout = async () => {
    await api.post('/api/auth/logout');
    qc.clear();
    navigate('/login');
    await qc.invalidateQueries({ queryKey: ['me'] });
  };

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 px-3">
      {NAV.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm',
              isActive
                ? 'bg-brand-50 font-medium text-brand-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )
          }
        >
          <n.icon className="size-4" />
          {n.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex h-full">
      {/* Sidebar (desktop) */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white md:flex print:hidden">
        <div className="px-5 py-4 text-base font-semibold tracking-tight text-slate-900">Billing</div>
        <div className="px-3 pb-3">
          <Button asChild className="w-full">
            <Link to="/documents/new?type=invoice">
              <Plus /> New invoice
            </Link>
          </Button>
        </div>
        {nav}
        <div className="border-t border-slate-100 p-3 text-xs text-slate-500">
          <div className="truncate" title={me.data?.user?.email}>
            {me.data?.user?.email}
          </div>
          <button
            onClick={logout}
            className="mt-1 inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
          >
            <LogOut className="size-3.5" /> Log out
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-white py-3 shadow-xl">
            <div className="flex items-center justify-between px-5 pb-3">
              <span className="font-semibold">Billing</span>
              <button onClick={() => setOpen(false)} aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {nav}
            <button
              onClick={logout}
              className="mx-5 mt-2 inline-flex items-center gap-1 text-sm text-slate-600"
            >
              <LogOut className="size-4" /> Log out
            </button>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 print:hidden">
          <button className="md:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <span className="font-semibold md:hidden">Billing</span>
          <div className="flex-1" />
          <EmailModeBadge mode={me.data?.emailMode} />
          <Button asChild size="sm" className="md:hidden">
            <Link to="/documents/new?type=invoice">
              <Plus /> New invoice
            </Link>
          </Button>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function EmailModeBadge({ mode }: { mode?: 'file' | 'smtp' }) {
  if (!mode) return null;
  return mode === 'smtp' ? (
    <span
      className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"
      title="Emails are sent for real"
    >
      Email: live (SMTP)
    </span>
  ) : (
    <span
      className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700"
      title="Emails are written as .eml files to storage/outbox and never sent"
    >
      Email: test mode (files)
    </span>
  );
}
