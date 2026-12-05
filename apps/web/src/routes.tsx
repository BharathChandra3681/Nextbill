import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const p = (loader: () => Promise<{ default: ComponentType }>) => lazy(loader);

export const routes: Array<{ path: string; Component: LazyExoticComponent<ComponentType> }> = [
  { path: '/', Component: p(() => import('./pages/DashboardPage')) },
  { path: '/documents', Component: p(() => import('./pages/PlaceholderPage')) },
  { path: '/documents/new', Component: p(() => import('./pages/PlaceholderPage')) },
  { path: '/documents/:id', Component: p(() => import('./pages/PlaceholderPage')) },
  { path: '/clients', Component: p(() => import('./pages/ClientsPage')) },
  { path: '/clients/:id', Component: p(() => import('./pages/ClientDetailPage')) },
  { path: '/projects', Component: p(() => import('./pages/ProjectsPage')) },
  { path: '/projects/:id', Component: p(() => import('./pages/ProjectDetailPage')) },
  { path: '/payments', Component: p(() => import('./pages/PlaceholderPage')) },
  { path: '/payments/new', Component: p(() => import('./pages/PlaceholderPage')) },
  { path: '/services', Component: p(() => import('./pages/ServicesPage')) },
  { path: '/reports', Component: p(() => import('./pages/PlaceholderPage')) },
  { path: '/settings/*', Component: p(() => import('./pages/settings/SettingsPage')) },
  { path: '/activity', Component: p(() => import('./pages/PlaceholderPage')) },
];
