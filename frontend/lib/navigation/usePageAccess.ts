'use client';

import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pagesApi } from '@/lib/api/pages';
import { useAuth } from '@/lib/auth/AuthContext';
import { ALL_PAGES_OPEN, isPathOpen } from './pageAccess';

/** Prefix of every page-visibility query; the account is part of the key, so nobody reads another's. */
export const PAGE_ACCESS_KEY = ['pages', 'access'] as const;

/**
 * Page visibility for the app's navigation: `isOpen('/games')` for a link, `home` for where to go
 * instead. Every menu and link asks this, never the page settings themselves. Re-read every minute and
 * when the window regains focus, so a page hidden meanwhile leaves the menu of an open session too.
 *
 * Display only: the pages (components/content/PageGate) and the API refuse hidden pages themselves.
 */
export function usePageAccess() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: [...PAGE_ACCESS_KEY, user?.id],
    queryFn: async ({ signal }) => (await pagesApi.access(signal)).data,
    enabled: Boolean(user),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const access = query.data ?? ALL_PAGES_OPEN;
  const isOpen = useCallback((href: string) => isPathOpen(access, href), [access]);
  /** The server has answered (or failed): until then a hidden page could still be listed. */
  return { isOpen, home: access.home, settled: !query.isPending };
}
