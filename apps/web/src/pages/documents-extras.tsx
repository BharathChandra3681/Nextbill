import type { ComponentType } from 'react';
import type { DocRow } from './DocumentsPage';

/** Extra row actions on the Bills list (e.g. Email) registered by later phases. */
export const documentRowExtras: Array<ComponentType<{ row: DocRow }>> = [];
