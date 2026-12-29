'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pagesApi, type ManagedPage } from '@/lib/api/pages';
import { useToast } from '@/lib/toast/ToastContext';

export const PAGES_KEY = ['admin', 'pages'] as const;

/** What else disabling a page does, where that is more than closing it. Added to the confirmation. */
export const DISABLE_NOTE: Readonly<Record<string, string>> = {
  landing: 'They get the sign-in form instead, and signed-in users go straight to their own area. Its sections and their settings are kept.',
  'manage-storage': 'Folders, Media, Documents, Trash and uploads close with it. Nothing is deleted: everyone’s files are back when you enable it again.',
  dashboard: 'After signing in they arrive on the next enabled page instead.',
  profile: 'They can’t change their name, photo or password meanwhile (a forgotten password can still be reset from the sign-in page).',
  settings: 'They can’t reach their account settings meanwhile.',
};

/** Every managed page, and the switch that enables or disables one. */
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
      toast.success(message ?? (data.enabled ? 'Page enabled successfully' : 'Page disabled successfully'));
    },
    onError: (err: Error) => toast.error(err.message),
    onSettled,
  });
  return { list, change };
}
