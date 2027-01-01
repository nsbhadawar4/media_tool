'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutGrid, List, UploadCloud } from 'lucide-react';
import { mediaApi } from '@/lib/api/media';
import { foldersApi } from '@/lib/api/folders';
import { useToast } from '@/lib/toast/ToastContext';
import { useMediaViewer } from '@/hooks/useMediaViewer';
import { useMediaSelection } from '@/hooks/useMediaSelection';
import { useDebounce } from '@/hooks/useDebounce';
import { useUploads } from '@/lib/upload/UploadContext';
import { MediaGrid, MediaGridSkeleton, type MediaView } from './MediaGrid';
import { MediaFilters } from './MediaFilters';
import type { FolderActions } from '@/components/folders/FolderCard';
import { BulkActionBar } from './BulkActionBar';
import { UploadButton } from './UploadButton';
import { checkBatch, labelFor, type UploadCategory } from '@/utils/uploadAccept';
import { MediaViewerModals } from '@/components/modals/MediaViewerModals';
import { FolderPickerModal } from '@/components/modals/FolderPickerModal';
import { RenameModal } from '@/components/ui/RenameModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Pagination } from '@/components/ui/Pagination';
import { ErrorState } from '@/components/ui/ErrorState';
import { downloadFilesSequentially } from '@/utils/bulkDownload';
import { ApiError } from '@/lib/api/client';
import type { FileType, Folder, Media, SortOption } from '@/types/api';

const PAGE_SIZE = 48;

/** One remembered choice per kind of page, so Documents can stay a list while Media stays a grid. */
const viewStorageKey = (documentsOnly: boolean) => `media_tool_view_${documentsOnly ? 'documents' : 'media'}`;

const byName = (a: Folder, b: Folder) => a.name.localeCompare(b.name);
const byAge = (a: Folder, b: Folder) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
/** The files' sort order, applied to folders. A folder has no size of its own, so those orders list them by name. */
const FOLDER_ORDER: Record<SortOption, (a: Folder, b: Folder) => number> = {
  newest: (a, b) => byAge(b, a),
  oldest: byAge,
  name_asc: byName,
  name_desc: (a, b) => byName(b, a),
  size_desc: byName,
  size_asc: byName,
};

interface MediaLibraryViewProps {
  /** Restrict the grid (and default upload destination) to this folder. Omit to show/upload across the whole library. */
  folderId?: string;
  fixedFileType?: FileType;
  /** The folders inside this one: listed before its files, under the same search, filter and sort. */
  folders?: readonly Folder[];
  folderActions?: FolderActions;
  /**
   * Everything this view is allowed to list. Omitted means the whole library, which is
   * what the dashboard and the folder pages want.
   *
   * Separate from `fixedFileType` because the Media page holds two types rather than one:
   * with only a single-type prop it could restrict to neither, so it restricted to nothing
   * and listed documents beside the photos.
   */
  allowedFileTypes?: readonly FileType[];
  /**
   * What this page's upload accepts, which is not always the same as what its grid shows.
   * The Media page lists photos and videos together, so it passes `media`; Documents shows
   * and takes one type, so it defaults to that. Omitted means "anything the library takes",
   * which is what the dashboard and the folder pages want.
   *
   * Sent with the upload and enforced by the server against the bytes — the check here is
   * only so the answer is immediate.
   */
  uploadCategory?: UploadCategory;
  emptyMessage?: string;
}

export function MediaLibraryView({
  folderId,
  fixedFileType,
  folders,
  folderActions,
  allowedFileTypes,
  uploadCategory,
  emptyMessage,
}: MediaLibraryViewProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { addFiles, setPanelRaised } = useUploads();

  // The field updates instantly; only the debounced value reaches the query, so typing
  // a filename does not fire a request per keystroke.
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput, 300);
  const [sort, setSort] = useState<SortOption>('newest');
  const [fileType, setFileType] = useState<FileType | undefined>(fixedFileType);
  const [page, setPage] = useState(1);
  const [isDragOver, setIsDragOver] = useState(false);

  const documentsOnly = fixedFileType === 'document';
  const [view, setView] = useState<MediaView>('grid');

  // Restored after mount, not during render: localStorage does not exist on the server, and
  // reading it in the initial state would make the first client render differ from the HTML.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(viewStorageKey(documentsOnly));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === 'grid' || saved === 'list') setView(saved);
    } catch {
      // Storage can be blocked; the default view is a perfectly good answer.
    }
  }, [documentsOnly]);

  const changeView = (next: MediaView) => {
    setView(next);
    try {
      localStorage.setItem(viewStorageKey(documentsOnly), next);
    } catch {
      // Not remembering the choice is harmless.
    }
  };

  const [mediaToRename, setMediaToRename] = useState<Media | null>(null);
  const [mediaToMove, setMediaToMove] = useState<Media | null>(null);
  const [mediaToDelete, setMediaToDelete] = useState<Media | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isBulkMoveOpen, setIsBulkMoveOpen] = useState(false);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [bulkLabel, setBulkLabel] = useState<string | null>(null);

  /**
   * What the grid actually asks for: the type chosen in the filter bar when there is one,
   * and otherwise everything this view is allowed to show. Never nothing — an unfiltered
   * request returns the whole library, documents included.
   */
  const visibleTypes = fileType ?? allowedFileTypes ?? (fixedFileType ? [fixedFileType] : undefined);

  const { data, isLoading, isPlaceholderData, isError, error, refetch } = useQuery({
    queryKey: ['media', folderId ?? 'all', String(visibleTypes ?? 'any'), search, sort, page],
    queryFn: () =>
      mediaApi.list({
        folderId,
        fileType: visibleTypes,
        search: search || undefined,
        sort,
        page,
        limit: PAGE_SIZE,
      }),
    // Keeps the previous page on screen while the next one loads, so the grid never
    // collapses to a skeleton mid-browse.
    placeholderData: (previous) => previous,
  });

  const media = data?.data ?? [];
  // Folders lead the first page. Choosing a file type asks for files only.
  const visibleFolders = useMemo(() => {
    if (!folders || fileType || page > 1) return [];
    const term = search.trim().toLowerCase();
    return folders.filter((f) => f.name.toLowerCase().includes(term)).sort(FOLDER_ORDER[sort]);
  }, [folders, fileType, page, search, sort]);
  const viewer = useMediaViewer(media);
  const selection = useMediaSelection(media);

  // Selecting items in one view then acting on them from another would be surprising, so
  // changing what the grid shows drops the selection.
  const viewKey = `${folderId ?? 'all'}|${String(visibleTypes ?? 'any')}|${search}|${sort}|${page}`;
  const { clear: clearSelection } = selection;
  useEffect(() => {
    clearSelection();
  }, [viewKey, clearSelection]);

  // Escape is the conventional way out of a selection; the viewer owns it while open.
  const hasSelection = selection.selectedCount > 0;
  const isViewerOpen = Boolean(viewer.activeMedia);
  useEffect(() => {
    if (!hasSelection || isViewerOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clearSelection();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [hasSelection, isViewerOpen, clearSelection]);

  const invalidateAfterChange = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['media'] });
    queryClient.invalidateQueries({ queryKey: ['folders'] });
    queryClient.invalidateQueries({ queryKey: ['folder'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }, [queryClient]);

  // The progress panel is mounted app-wide now, so this view has to tell it when the bulk
  // action bar is docked over the same corner. Cleared on unmount, or the panel would stay
  // lifted over a page that has no bulk bar at all.
  useEffect(() => {
    setPanelRaised(selection.selectedCount > 0);
    return () => setPanelRaised(false);
  }, [selection.selectedCount, setPanelRaised]);

  /**
   * The category this page uploads under. Falls back to the type its grid is pinned to,
   * so Documents needs to say nothing and pages that mix types opt in explicitly.
   */
  const activeUploadCategory: UploadCategory | undefined = uploadCategory ?? fixedFileType;

  const handleFilesSelected = (files: File[]) => {
    /**
     * The whole selection is refused if any file does not belong here, rather than the
     * offending files being dropped and the rest uploaded. Half-completing an action
     * nobody asked to have split leaves someone believing files arrived that never did —
     * and the server enforces the same rule anyway, so a partial upload would only move
     * the failure later.
     */
    const verdict = checkBatch(files, activeUploadCategory);
    if (!verdict.ok) {
      toast.error(verdict.message!);
      return;
    }

    if (files.length > 0) {
      addFiles(files, folderId ?? null, activeUploadCategory);
    }
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    setPage(1);
  };

  const handleRename = async (newName: string) => {
    if (!mediaToRename) return;
    try {
      await mediaApi.rename(mediaToRename.id, newName);
      toast.success('File renamed');
      invalidateAfterChange();
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Failed to rename file');
    }
  };

  const handleMove = async (targetFolderId: string | null) => {
    if (!mediaToMove) return;
    try {
      await mediaApi.move(mediaToMove.id, targetFolderId);
      toast.success('File moved');
      invalidateAfterChange();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to move file');
    }
  };

  const handleSetCover = async (item: Media) => {
    if (!folderId) return;
    try {
      await foldersApi.update(folderId, { coverImage: item.id });
      toast.success('Folder cover updated');
      queryClient.invalidateQueries({ queryKey: ['folder'] });
      queryClient.invalidateQueries({ queryKey: ['folders'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to set folder cover');
    }
  };

  const handleDelete = async () => {
    if (!mediaToDelete) return;
    setIsDeleting(true);
    try {
      await mediaApi.remove(mediaToDelete.id);
      toast.success('Moved to trash');
      invalidateAfterChange();
      setMediaToDelete(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete file');
    } finally {
      setIsDeleting(false);
    }
  };

  /** Summarises a bulk response, which can partially succeed. */
  const reportBulkResult = (
    result: { succeeded: Media[]; failed: Array<{ id: string; error: string }> },
    { done, failedAll }: { done: string; failedAll: string },
  ) => {
    const { succeeded, failed } = result;
    if (succeeded.length === 0) {
      toast.error(failedAll);
      return;
    }
    toast.success(
      `${done} ${succeeded.length} file${succeeded.length === 1 ? '' : 's'}` +
        (failed.length > 0 ? ` · ${failed.length} skipped` : ''),
    );
  };

  const handleBulkDelete = async () => {
    const ids = selection.selectedItems.map((item) => item.id);
    setBulkLabel(`Deleting ${ids.length}…`);
    try {
      const { data: result } = await mediaApi.bulkRemove(ids);
      reportBulkResult(result, {
        done: 'Moved to trash:',
        failedAll: 'None of the selected files could be moved to trash',
      });
      invalidateAfterChange();
      clearSelection();
      setIsBulkDeleteOpen(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to delete files');
    } finally {
      setBulkLabel(null);
    }
  };

  const handleBulkMove = async (targetFolderId: string | null) => {
    const ids = selection.selectedItems.map((item) => item.id);
    setBulkLabel(`Moving ${ids.length}…`);
    try {
      const { data: result } = await mediaApi.bulkMove(ids, targetFolderId);
      reportBulkResult(result, {
        done: 'Moved',
        failedAll: 'None of the selected files could be moved',
      });
      invalidateAfterChange();
      clearSelection();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to move files');
    } finally {
      setBulkLabel(null);
    }
  };

  // Cancels an in-progress bulk download if the component unmounts part-way through.
  const downloadAbort = useRef<AbortController | null>(null);
  useEffect(() => () => downloadAbort.current?.abort(), []);

  const handleBulkDownload = async () => {
    const files = selection.selectedItems.map((item) => ({
      url: item.downloadUrl,
      name: item.originalName,
    }));

    const controller = new AbortController();
    downloadAbort.current = controller;
    setBulkLabel(`Starting ${files.length} download${files.length === 1 ? '' : 's'}…`);

    try {
      const started = await downloadFilesSequentially(files, {
        signal: controller.signal,
        onProgress: (completed, total) => setBulkLabel(`Downloading ${completed} of ${total}…`),
      });
      if (started > 0) {
        toast.success(`Started ${started} download${started === 1 ? '' : 's'}`);
      }
    } finally {
      downloadAbort.current = null;
      setBulkLabel(null);
    }
  };

  const total = data?.meta?.total ?? media.length;

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragOver(false);
        handleFilesSelected(Array.from(event.dataTransfer.files));
      }}
      className="relative"
    >
      {/* One wrapping row: search, type and sort, then the count, layout and Upload pushed right.
          Every control is 40px tall, so a wrapped line still lines up. */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <MediaFilters
          search={searchInput}
          onSearchChange={handleSearchChange}
          sort={sort}
          onSortChange={(value) => {
            setSort(value);
            setPage(1);
          }}
          fileType={fileType}
          onFileTypeChange={fixedFileType ? undefined : (value) => {
            setFileType(value);
            setPage(1);
          }}
          showTypeFilter={!fixedFileType}
          availableFileTypes={allowedFileTypes}
          searchPlaceholder={folderId ? 'Search this folder…' : undefined}
        />
        <div className="ml-auto flex shrink-0 items-center gap-3">
          {!isLoading && (
            <p className={`hidden whitespace-nowrap text-xs text-muted ${visibleFolders.length ? '2xl:block' : 'sm:block'}`}>
              {visibleFolders.length > 0 && `${visibleFolders.length} folder${visibleFolders.length === 1 ? '' : 's'} · `}
              {total} file{total === 1 ? '' : 's'}
            </p>
          )}
          <div role="group" aria-label="Layout" className="flex rounded-xl border border-border bg-surface p-1">
            {(
              [
                { value: 'grid', label: 'Grid view', Icon: LayoutGrid },
                { value: 'list', label: 'List view', Icon: List },
              ] as const
            ).map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => changeView(value)}
                aria-pressed={view === value}
                aria-label={label}
                data-tooltip={label}
                className={`flex h-[30px] w-[30px] items-center justify-center rounded-lg transition duration-150 ${
                  view === value ? 'bg-surface-hover text-foreground shadow-card' : 'text-muted hover:text-foreground'
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>
          <UploadButton onFilesSelected={handleFilesSelected} uploadCategory={activeUploadCategory} className="h-10" />
        </div>
      </div>

      {/* Falling through to the empty state here would tell the user their folder is
          empty when the request simply failed. */}
      {isError ? (
        <div className="flex flex-col gap-4">
          {visibleFolders.length > 0 && <MediaGrid media={[]} folders={visibleFolders} folderActions={folderActions} view={view} onPreview={(item) => viewer.openAt(item.id)} onRename={setMediaToRename} onMove={setMediaToMove} onDelete={setMediaToDelete} />}
          <ErrorState error={error} onRetry={() => refetch()} subject="files" />
        </div>
      ) : isLoading ? (
        <MediaGridSkeleton view={view} />
      ) : (
        <div className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <MediaGrid
            media={media}
            folders={visibleFolders}
            folderActions={folderActions}
            onPreview={(item) => viewer.openAt(item.id)}
            onRename={setMediaToRename}
            onMove={setMediaToMove}
            onDelete={setMediaToDelete}
            onSetCover={folderId ? handleSetCover : undefined}
            emptyMessage={searchInput ? `${folderId ? 'Nothing matches' : 'No files match'} “${searchInput}”.` : emptyMessage}
            selection={selection}
            view={view}
            documentsOnly={documentsOnly}
            isSearching={Boolean(searchInput)}
            onClearSearch={() => handleSearchChange('')}
          />
        </div>
      )}

      {data?.meta && <Pagination meta={data.meta} onPageChange={setPage} />}

      {isDragOver && (
        <div className="animate-fade-in pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/70 p-4 backdrop-blur-md">
          <div className="flex w-full max-w-md flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-accent bg-surface-elevated px-10 py-12 text-center shadow-pop">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/12 text-accent">
              <UploadCloud className="h-7 w-7" />
            </span>
            <p className="text-lg font-semibold tracking-tight text-foreground">Drop files to upload</p>
            {activeUploadCategory && (
              <p className="text-xs text-muted">
                Only {labelFor(activeUploadCategory)} files are accepted here
              </p>
            )}
          </div>
        </div>
      )}

      <BulkActionBar
        selection={selection}
        onDownload={handleBulkDownload}
        onMove={() => setIsBulkMoveOpen(true)}
        onDelete={() => setIsBulkDeleteOpen(true)}
        busyLabel={bulkLabel}
      />

      <MediaViewerModals viewer={viewer} />

      <RenameModal
        key={mediaToRename?.id ?? 'rename-none'}
        isOpen={Boolean(mediaToRename)}
        onClose={() => setMediaToRename(null)}
        onSubmit={handleRename}
        title="Rename file"
        initialValue={mediaToRename?.originalName ?? ''}
      />

      <FolderPickerModal
        isOpen={Boolean(mediaToMove)}
        onClose={() => setMediaToMove(null)}
        onSelect={handleMove}
        title={`Move “${mediaToMove?.originalName ?? ''}”`}
      />

      <FolderPickerModal
        isOpen={isBulkMoveOpen}
        onClose={() => setIsBulkMoveOpen(false)}
        onSelect={handleBulkMove}
        title={`Move ${selection.selectedCount} file${selection.selectedCount === 1 ? '' : 's'}`}
      />

      <ConfirmDialog
        isOpen={Boolean(mediaToDelete)}
        onClose={() => setMediaToDelete(null)}
        onConfirm={handleDelete}
        title="Move to trash?"
        description={`“${mediaToDelete?.originalName ?? ''}” will be moved to trash. You can restore it later.`}
        confirmLabel="Move to trash"
        isLoading={isDeleting}
      />

      <ConfirmDialog
        isOpen={isBulkDeleteOpen}
        onClose={() => setIsBulkDeleteOpen(false)}
        onConfirm={handleBulkDelete}
        title={`Move ${selection.selectedCount} file${selection.selectedCount === 1 ? '' : 's'} to trash?`}
        description="They will be moved to trash together. You can restore them later."
        confirmLabel="Move to trash"
        isLoading={Boolean(bulkLabel)}
      />
    </div>
  );
}
