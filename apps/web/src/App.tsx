import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useMe } from './lib/auth';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { SetupWizard } from './pages/SetupWizard';
import { routes } from './routes';

const PrintDocumentPage = lazy(() => import('./print/PrintDocumentPage'));

function Loading() {
  return <div className="flex h-full items-center justify-center text-sm text-slate-400">Loading…</div>;
}

export function App() {
  const location = useLocation();
  const me = useMe();

  // The print route is used by the PDF engine with a one-time token and needs no login.
  if (location.pathname.startsWith('/print/')) {
    return (
      <Suspense fallback={null}>
        <Routes>
          <Route path="/print/:kind/:id" element={<PrintDocumentPage />} />
        </Routes>
      </Suspense>
    );
  }

  if (me.isLoading || !me.data) return <Loading />;
  const { user, needsUser } = me.data;

  // The company profile is built in; first run only creates the login.
  if (needsUser) {
    return (
      <Routes>
        <Route path="/setup" element={<SetupWizard />} />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    );
  }
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="*"
          element={<Navigate to="/login" replace state={{ from: location.pathname + location.search }} />}
        />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        {routes.map((r) => (
          <Route
            key={r.path}
            path={r.path}
            element={
              <Suspense fallback={<Loading />}>
                <r.Component />
              </Suspense>
            }
          />
        ))}
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/setup" element={<Navigate to="/" replace />} />
        <Route path="*" element={<div className="p-8 text-sm text-slate-500">Page not found.</div>} />
      </Route>
    </Routes>
  );
}
