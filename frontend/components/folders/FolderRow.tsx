'use client';

import Link from 'next/link';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { DropdownMenu } from '@/components/ui/DropdownMenu';
import { formatRelativeTime } from '@/utils/format';
import type { Folder } from '@/types/api';
import { folderMenuItems, type FolderActions } from './FolderCard';
import { FolderIcon } from './FolderIcon';

/** One folder as a row: the list-view counterpart of FolderCard, laid out like the file rows (MediaRow) it sits above. */
export function FolderRow({ folder, ...actions }: FolderActions & { folder: Folder }) {
  const router = useNavigationRouter();
  const href = `/folders/${folder._id}`;
  const itemLabel = `${folder.itemCount} ${folder.itemCount === 1 ? 'item' : 'items'}`;

  return (
    <div className="relative flex items-center gap-3 border-b border-border px-3 py-2.5 transition-colors duration-150 last:border-b-0 hover:bg-surface-hover/60 sm:px-4">
      <Link
        href={href}
        aria-label={`Open folder ${folder.name}, ${itemLabel}`}
        className="absolute inset-0 z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      />
      {/* Where a file row has its checkbox, so names line up. */}
      <span aria-hidden className="w-5 shrink-0" />
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-[#FBF6F3]">
        <FolderIcon hasContents={folder.itemCount > 0} className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground" title={folder.name}>
          {folder.name}
        </p>
        <p className="mt-0.5 truncate text-xs tabular-nums text-muted">{itemLabel}</p>
      </div>
      <span className="hidden shrink-0 text-right text-xs text-muted lg:block" title="Last updated">
        {formatRelativeTime(folder.updatedAt)}
      </span>
      <div className="relative z-20 shrink-0">
        <DropdownMenu triggerLabel={`Actions for folder ${folder.name}`} items={folderMenuItems(folder, () => router.push(href), actions)} />
      </div>
    </div>
  );
}
