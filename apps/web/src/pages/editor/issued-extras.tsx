import type { ComponentType } from 'react';
import type { DocumentViewResponse, PaperDoc } from '@/components/paper/types';

/** Extra buttons for issued documents (Email, Make recurring…) registered by later phases. */
export const issuedExtras: Array<
  ComponentType<{ doc: PaperDoc; view: DocumentViewResponse; onReload: () => void }>
> = [];
