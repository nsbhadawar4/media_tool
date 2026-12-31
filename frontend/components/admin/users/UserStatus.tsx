'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '@/lib/api/admin';
import { useToast } from '@/lib/toast/ToastContext';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DangerConfirmDialog } from '@/components/ui/DangerConfirmDialog';

/** "Suspended" is the admin panel's word for an account with isActive=false. */
export function UserStatusBadge({ isActive }: { isActive: boolean }) {
  return isActive ? <Badge variant="success">Active</Badge> : <Badge variant="danger">Suspended</Badge>;
}

interface StatusTarget {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
}

/**
 * Suspend / activate with a confirmation step. The server is what enforces a suspension — it
 * refuses the account on every request, ends its sessions and blocks sign-in — so on success
 * every ['admin', …] query is refreshed rather than patching one row locally.
 *
 * Returns `request(user)` to open the dialog, and the dialog element to render.
 */
export function useUserStatusAction() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<StatusTarget | null>(null);

  const mutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => adminApi.setStatus(id, isActive),
    onSuccess: (_result, { isActive }) => {
      toast.success(isActive ? 'Account activated' : 'Account suspended');
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      setTarget(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const suspending = target?.isActive ?? false;
  const dialog = (
    <ConfirmDialog
      isOpen={target !== null}
      onClose={() => !mutation.isPending && setTarget(null)}
      title={suspending ? `Suspend ${target?.name}?` : `Activate ${target?.name}?`}
      description={
        suspending
          ? `${target?.email} will be signed out on every device immediately and won't be able to sign in. Their files, folders and reviews are kept, and you can activate the account again at any time.`
          : `${target?.email} will be able to sign in again. Sessions that were open before the suspension stay signed out, so they will need to sign in afresh.`
      }
      confirmLabel={suspending ? 'Suspend account' : 'Activate account'}
      isDangerous={suspending}
      isLoading={mutation.isPending}
      onConfirm={() => target && mutation.mutate({ id: target.id, isActive: !target.isActive })}
    />
  );

  return { request: setTarget, dialog, isPending: mutation.isPending };
}

interface DeleteTarget {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  folderCount: number;
  mediaCount: number;
}

/**
 * Delete an account for good, after typing DELETE. The server removes the account only (its folders and
 * files stay stored), signs it out everywhere and records the deletion in the activity log.
 *
 * Returns `request(user)` to open the dialog, and the dialog element to render.
 */
export function useUserDeleteAction() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<DeleteTarget | null>(null);

  // A failure is shown inside the dialog, which stays open.
  const mutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteUser(id),
    onSuccess: () => {
      toast.success('Account deleted');
      setTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });

  const count = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
  const dialog = (
    <DangerConfirmDialog
      // Remounts per account so the typed phrase never carries over.
      key={target?.id ?? 'none'}
      isOpen={target !== null}
      onClose={() => !mutation.isPending && setTarget(null)}
      onConfirm={async () => {
        if (target) await mutation.mutateAsync(target.id);
      }}
      isLoading={mutation.isPending}
      title={`Delete ${target?.name}?`}
      confirmationPhrase="DELETE"
      confirmLabel="Delete account"
      warning="The account cannot be restored."
      consequences={
        target && (
          <div className="space-y-2">
            <p>
              <span className="font-medium [overflow-wrap:anywhere]">{target.email}</span> is signed out on every device and can no longer sign in. Signing up again starts a new, empty account.
            </p>
            {(target.folderCount > 0 || target.mediaCount > 0) && (
              <p className="text-muted">
                {count(target.folderCount, 'folder')} and {count(target.mediaCount, 'file')} stay in storage, but nobody can open them from the app.
              </p>
            )}
            {target.isActive && <p className="text-muted">To block the account for now, suspend it instead.</p>}
          </div>
        )
      }
    />
  );

  return { request: setTarget, dialog, isPending: mutation.isPending };
}
