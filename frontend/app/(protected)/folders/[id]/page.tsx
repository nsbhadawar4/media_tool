'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FolderPlus, MoreHorizontal, PencilLine, FolderInput, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { DropdownMenu } from '@/components/ui/DropdownMenu';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { FolderModal } from '@/components/folders/FolderModal';
import { FolderPickerModal } from '@/components/modals/FolderPickerModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorState } from '@/components/ui/ErrorState';
import { Breadcrumbs } from '@/components/folders/Breadcrumbs';
import { FolderCrudModals } from '@/components/folders/FolderCrudModals';
import { MediaLibraryView } from '@/components/media/MediaLibraryView';
import { useFolderCrud } from '@/hooks/useFolderCrud';
import { useToast } from '@/lib/toast/ToastContext';
import { useUploads } from '@/lib/upload/UploadContext';
import { foldersApi } from '@/lib/api/folders';
import { ApiError } from '@/lib/api/client';

export default function FolderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useNavigationRouter();
  const queryClient = useQueryClient();
  const toast = useToast();

  const subfolderCrud = useFolderCrud(id);
  const { requestUpload } = useUploads();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['folder', id],
    queryFn: () => foldersApi.get(id),
  });

  if (isLoading) return <FullPageSpinner />;
  if (isError || !data) {
    return (
      <ErrorState
        error={error ?? new Error('Folder not found')}
        onRetry={() => refetch()}
        subject="this folder"
      />
    );
  }

  const { folder, breadcrumbs, subfolders } = data.data;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['folder'] });
    queryClient.invalidateQueries({ queryKey: ['folders'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const handleEdit = async (input: { name: string; description?: string }) => {
    try {
      await foldersApi.update(folder._id, input);
      toast.success('Folder updated');
      invalidate();
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Failed to update folder');
    }
  };

  const handleMove = async (targetParentId: string | null) => {
    try {
      await foldersApi.update(folder._id, { parentFolder: targetParentId });
      toast.success('Folder moved');
      invalidate();
      router.push(targetParentId ? `/folders/${targetParentId}` : '/folders');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to move folder');
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await foldersApi.remove(folder._id);
      toast.success('Folder moved to trash');
      invalidate();
      router.push(folder.parentFolder ? `/folders/${folder.parentFolder}` : '/folders');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete folder');
      setIsDeleting(false);
    }
  };

  return (
    <div>
      {/*
        Breadcrumbs already show the whole trail, but they are a row of small targets and
        the one people reach for most is "up one level". This is that one step, at a size
        worth aiming at on a phone. It resolves to a fixed destination rather than
        history.back(), which could just as easily lead back out of the app.
      */}
      <Link
        href={folder.parentFolder ? `/folders/${folder.parentFolder}` : '/folders'}
        className="mb-2 -ml-1.5 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-muted transition hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 lg:min-h-8"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </Link>

      <Breadcrumbs items={breadcrumbs} currentName={folder.name} />

      <PageHeader
        title={folder.name}
        description={folder.description || `${folder.itemCount} item${folder.itemCount === 1 ? '' : 's'}`}
        actions={
          <>
            <Button onClick={() => subfolderCrud.setIsCreateOpen(true)}>
              <FolderPlus className="h-4 w-4" />
              New subfolder
            </Button>
            <DropdownMenu
              trigger={<MoreHorizontal className="h-4 w-4" />}
              triggerClassName="border border-border bg-surface hover:bg-surface-hover"
              items={[
                { label: 'Rename folder', icon: <PencilLine className="h-4 w-4" />, onClick: () => setIsEditOpen(true) },
                { label: 'Move folder', icon: <FolderInput className="h-4 w-4" />, onClick: () => setIsMoveOpen(true) },
                {
                  label: 'Delete folder',
                  icon: <Trash2 className="h-4 w-4" />,
                  onClick: () => setIsDeleteOpen(true),
                  danger: true,
                },
              ]}
            />
          </>
        }
      />

      {/* One toolbar and one grid: the folders inside this one first, then its own files. */}
      <MediaLibraryView
        key={folder._id}
        folderId={folder._id}
        folders={subfolders}
        folderActions={{
          onRename: subfolderCrud.setFolderToRename,
          onMove: subfolderCrud.setFolderToMove,
          onDelete: subfolderCrud.setFolderToDelete,
          onUpload: (target) => requestUpload(target._id),
        }}
        emptyMessage="Upload photos, videos or documents into this folder."
      />

      <FolderCrudModals crud={subfolderCrud} />

      <FolderModal
        key={isEditOpen ? `edit-${folder._id}` : 'edit-closed'}
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        onSubmit={handleEdit}
        folder={folder}
      />
      <FolderPickerModal
        isOpen={isMoveOpen}
        onClose={() => setIsMoveOpen(false)}
        onSelect={handleMove}
        title={`Move "${folder.name}"`}
        excludeFolderId={folder._id}
      />
      <ConfirmDialog
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Move folder to trash?"
        description={
          `"${folder.name}", its ${folder.itemCount} file${folder.itemCount === 1 ? '' : 's'} and every ` +
          'subfolder inside it will be moved to trash together. Nothing is removed from storage, and ' +
          'restoring the folder brings all of it back.'
        }
        confirmLabel="Move to trash"
        isLoading={isDeleting}
      />
    </div>
  );
}
