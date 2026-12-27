import { api } from './client';
import type { PageAccess } from '@/lib/navigation/pageAccess';

export type PageCategory = 'website' | 'library' | 'learning' | 'games' | 'account';

/** One user-facing page as Admin → Manage Pages sees it. */
export interface ManagedPage {
  pageKey: string;
  title: string;
  description: string;
  route: string;
  icon: string;
  category: PageCategory;
  enabled: boolean;
  sortOrder: number;
  isSystemPage: boolean;
  /** Its feature is switched off under Content, which closes the page whatever is set here. */
  featureOff: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: { name: string | null; email: string | null } | null;
}

export const pagesApi = {
  /** The signed-in account's closed pages. */
  access: (signal?: AbortSignal) => api.get<PageAccess>('/api/pages/access', undefined, signal),
  /** Administrators only. */
  list: (signal?: AbortSignal) => api.get<ManagedPage[]>('/api/admin/pages', undefined, signal),
  setEnabled: (pageKey: string, enabled: boolean) => api.patch<ManagedPage>(`/api/admin/pages/${encodeURIComponent(pageKey)}`, { enabled }),
};
