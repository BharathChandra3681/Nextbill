import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { DocumentViewResponse } from '@/components/paper/types';
import { DraftEditor } from './DraftEditor';
import type { EditorContextResponse } from './types';

/** Drafts created in this tab: id → the editor key they were created under (so the URL change never remounts). */
const createdKeys = new Map<string, string>();

/** /documents/new?type=… and /documents/:id share this page, so creating a draft never remounts the editor. */
export default function EditorPage() {
  const { id = 'new' } = useParams();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const [epoch, setEpoch] = useState(0);
  const ctx = useQuery({
    queryKey: ['editor-context'],
    queryFn: () => api.get<EditorContextResponse>('/api/editor/context'),
    staleTime: 30_000,
  });
  const isNew = id === 'new';
  const key = isNew
    ? `new-${sp.get('type') ?? 'invoice'}-${sp.get('from') ?? ''}-${sp.get('clientId') ?? ''}`
    : (createdKeys.get(id) ?? id);
  const createdHere = !isNew && createdKeys.has(id);
  const view = useQuery({
    queryKey: ['document', id],
    queryFn: () => api.get<DocumentViewResponse>(`/api/documents/${id}`),
    enabled: !isNew && !createdHere,
  });
  if (!ctx.data || (!isNew && !createdHere && !view.data)) {
    if (view.error) return <div className="p-6 text-sm text-red-600">{view.error.message}</div>;
    return <div className="p-6 text-sm text-slate-400">Loading…</div>;
  }
  return (
    <DraftEditor
      key={`${key}-${epoch}`}
      editorCtx={ctx.data}
      initialView={isNew || createdHere ? null : view.data!}
      liveView={createdHere ? null : (view.data ?? null)}
      search={sp}
      onReload={() => {
        createdKeys.delete(id);
        setEpoch((e) => e + 1);
      }}
      onCreated={(newId) => {
        createdKeys.set(newId, key);
        navigate(`/documents/${newId}`, { replace: true });
      }}
    />
  );
}
