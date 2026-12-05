import type { ComponentType } from 'react';
import type { Project } from '@/lib/types';

/** Extra sections on the project page (documents, billed vs contract) — registered by later phases. */
export const projectExtras: Array<ComponentType<{ project: Project }>> = [];
