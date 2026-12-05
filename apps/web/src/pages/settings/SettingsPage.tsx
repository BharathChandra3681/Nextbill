import { NavLink, Navigate, Route, Routes } from 'react-router';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/ui/card';
import { settingsSections } from './sections';

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <div className="flex flex-col gap-6 lg:flex-row">
        <nav className="flex shrink-0 gap-1 overflow-x-auto lg:w-48 lg:flex-col">
          {settingsSections.map((s) => (
            <NavLink
              key={s.path}
              to={`/settings/${s.path}`}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-1.5 text-sm whitespace-nowrap',
                  isActive
                    ? 'bg-white font-medium text-brand-700 shadow-sm'
                    : 'text-slate-600 hover:bg-white',
                )
              }
            >
              {s.label}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0 flex-1">
          <Routes>
            <Route index element={<Navigate to="company" replace />} />
            {settingsSections.map((s) => (
              <Route key={s.path} path={s.path} element={<s.Component />} />
            ))}
          </Routes>
        </div>
      </div>
    </>
  );
}
