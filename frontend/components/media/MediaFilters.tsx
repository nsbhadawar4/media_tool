'use client';

import { Select } from '@/components/ui/Select';
import { SearchInput } from '@/components/ui/SearchInput';
import { cn } from '@/utils/cn';
import type { FileType, SortOption } from '@/types/api';

const TYPE_FILTERS: Array<{ label: string; value: FileType | undefined }> = [
  { label: 'All', value: undefined },
  { label: 'Images', value: 'image' },
  { label: 'Videos', value: 'video' },
  { label: 'Documents', value: 'document' },
];

const SORT_OPTIONS: Array<{ label: string; value: SortOption }> = [
  { label: 'Newest first', value: 'newest' },
  { label: 'Oldest first', value: 'oldest' },
  { label: 'Name A–Z', value: 'name_asc' },
  { label: 'Name Z–A', value: 'name_desc' },
  { label: 'Largest first', value: 'size_desc' },
  { label: 'Smallest first', value: 'size_asc' },
];

interface MediaFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  sort: SortOption;
  onSortChange: (value: SortOption) => void;
  fileType?: FileType;
  onFileTypeChange?: (value: FileType | undefined) => void;
  /**
   * The types this view may show at all. The buttons narrow within it and can never widen
   * past it — a "Documents" button on a page that holds photos and videos would return an
   * empty grid and read as a bug.
   */
  availableFileTypes?: readonly FileType[];
  showTypeFilter?: boolean;
  searchPlaceholder?: string;
}

export function MediaFilters({
  search,
  onSearchChange,
  sort,
  onSortChange,
  fileType,
  availableFileTypes,
  onFileTypeChange,
  showTypeFilter = true,
  searchPlaceholder = 'Search files…',
}: MediaFiltersProps) {
  return (
    // `contents`: the search and the filter group sit straight in the toolbar's own wrapping row
    // (MediaLibraryView), so they share one line when there is room and wrap cleanly when not.
    <div className="contents">
      <SearchInput value={search} onChange={onSearchChange} placeholder={searchPlaceholder} className="w-full sm:w-60 sm:max-w-60 sm:flex-none" />

      <div className="flex w-full min-w-0 max-w-full items-center gap-2 sm:w-auto">
        {showTypeFilter && onFileTypeChange && (
          <div className="app-no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl sm:flex-none border border-border bg-surface p-1">
            {TYPE_FILTERS.filter(
            (filter) =>
              filter.value === undefined ||
              !availableFileTypes ||
              availableFileTypes.includes(filter.value),
          ).map((filter) => (
              <button
                key={filter.label}
                type="button"
                onClick={() => onFileTypeChange(filter.value)}
                aria-pressed={fileType === filter.value}
                className={cn(
                  'inline-flex h-[30px] shrink-0 items-center rounded-lg px-2.5 text-[13px] max-[399px]:px-1.5 sm:px-3 font-medium transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50',
                  fileType === filter.value
                    ? 'bg-surface-hover text-foreground shadow-card'
                    : 'text-muted hover:text-foreground',
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
        )}

        {/* Never squeezed: the sort label stays whole; on a narrow phone the type tabs scroll instead. */}
        <div className="shrink-0">
          <Select
            aria-label="Sort files"
            value={sort}
            onChange={(event) => onSortChange(event.target.value as SortOption)}
            options={SORT_OPTIONS}
            className="h-10"
          />
        </div>
      </div>
    </div>
  );
}
