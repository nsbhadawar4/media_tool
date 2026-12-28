'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pagesApi, type ManagedPage } from '@/lib/api/pages';
import { useToast } from '@/lib/toast/ToastContext';

const PAGES_KEY = ['admin', 'pages'] as const;

/** Pages whose hiding takes away more than a page: confirmed first. The rest switch at once. */
export const HIDE_WARNING: Readonly<Record<string, string>> = {
  landing: 'The website’s address opens the sign-in form for visitors, and signed-in users go straight to their own area. Administrators can still open it. Its sections and their settings are kept.',
  'manage-storage': 'Folders, Media, Documents, Trash and uploads close with it for every user. Nothing is deleted: everyone’s files are back when you show it again.',
  dashboard: 'Users will arrive on the next visible page after signing in instead of their dashboard.',
  profile: 'Users won’t be able to change their name, photo or password while it is hidden (a forgotten password can still be reset from the sign-in page).',
  settings: 'Users won’t be able to reach their account settings while it is hidden.',
};

/** Every managed page, and the switch that shows or hides one: the same state on every admin screen. */
export function useManagedPages({ onSettled }: { onSettled?: () => void } = {}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: PAGES_KEY, queryFn: async ({ signal }) => (await pagesApi.list(signal)).data });
  const change = useMutation({
    mutationFn: ({ page, enabled }: { page: ManagedPage; enabled: boolean }) => pagesApi.setEnabled(page.pageKey, enabled),
    onSuccess: ({ data, message }) => {
      // Pages that belong to this one open or close with it: their rows are read again.
      if (data.pageKey === 'manage-storage') void queryClient.invalidateQueries({ queryKey: PAGES_KEY });
      // Only the row that changed; nothing else on the screen is loaded again.
      queryClient.setQueryData<ManagedPage[]>(PAGES_KEY, (rows) => rows?.map((p) => (p.pageKey === data.pageKey ? data : p)));
      toast.success(message ?? (data.enabled ? 'Page enabled successfully' : 'Page hidden successfully'));
    },
    onError: (err: Error) => toast.error(err.message),
    onSettled,
  });
  return { list, change };
}
