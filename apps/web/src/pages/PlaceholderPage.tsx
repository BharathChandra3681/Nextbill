import { useLocation } from 'react-router';

export default function PlaceholderPage() {
  const { pathname } = useLocation();
  return <div className="text-sm text-slate-500">{pathname} — coming in a later build phase.</div>;
}
