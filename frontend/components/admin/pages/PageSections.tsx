'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, ArrowRight, LayoutTemplate, PencilLine, Plus, Search, SearchX, Trash2 } from 'lucide-react';
import { adminContentApi, type AdminContentItem, type ContentType } from '@/lib/api/adminContent';
import { LIFECYCLE_KEY, lifecycleApi } from '@/lib/api/contentLifecycle';
import { useToast } from '@/lib/toast/ToastContext';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DropdownMenu } from '@/components/ui/DropdownMenu';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Toggle } from '@/components/ui/Toggle';
import { ContentFormDialog } from '@/components/admin/content/ContentFormDialog';
import { LabelDialog } from '@/components/admin/content/LabelDialog';
import { CONTENT_TYPES } from '@/components/admin/content/contentTypes';
import { cn } from '@/utils/cn';
import { blockedBy, CONTENT_SCREENS, disableEffect, filterSections, isShown, removeEffect, sectionOwner, sectionPatch, sectionsOf, type PageOption, type PageSectionsInfo, type SectionFilter } from './sectionRules';
import { SortableSections } from './SortableSections';
import { PAGES_KEY } from './useManagedPages';

const FILTERS: ReadonlyArray<{ value: SectionFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
];
const LIMIT = 100;

const sectionsQuery = (type: ContentType) => ({
  // Under ['admin', 'content', 'items'], like every other list of these entries: a change anywhere refreshes it.
  queryKey: ['admin', 'content', 'items', { type, complete: true }] as const,
  queryFn: async (): Promise<AdminContentItem[]> => {
    const rows: AdminContentItem[] = [];
    for (let page = 1; ; page++) {
      const res = await adminContentApi.list({ type, status: 'live', sort: 'order', page, limit: LIMIT });
      rows.push(...res.data);
      if (res.data.length < LIMIT) return rows;
    }
  },
});

const linkButton =
  'inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-3 text-[13px] font-medium text-foreground transition hover:border-border-strong hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40';

/** The sections of the selected page, and of no other. */
export function PageSections({ option }: { option: PageOption }) {
  const info = sectionsOf(option.key);
  if (info) return <SectionList option={option} info={info} />;
  const screen = CONTENT_SCREENS[option.key];
  return (
    <section aria-labelledby="page-sections">
      <h2 id="page-sections" className="mb-3 text-lg font-semibold tracking-tight text-foreground">
        Page sections
      </h2>
      <EmptyState
        icon={LayoutTemplate}
        title={screen ? `Managed in ${screen.label}` : 'No sections yet'}
        description={
          screen
            ? `${screen.what} on this page are switched on and off in ${screen.label}, and only there.`
            : `${option.title} doesn’t have any sections configured. The page is enabled or disabled as a whole.`
        }
        className="py-12"
        action={
          screen && (
            <Link href={screen.href} className={linkButton}>
              Open {screen.label}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )
        }
      />
    </section>
  );
}

function SectionList({ option, info }: { option: PageOption; info: PageSectionsInfo }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SectionFilter>('all');
  const [editing, setEditing] = useState<AdminContentItem | null>(null);
  // Counts the times "Add section" was opened: each starts from an empty form.
  const [adding, setAdding] = useState({ open: false, time: 0 });
  const [disabling, setDisabling] = useState<AdminContentItem | null>(null);
  const [removing, setRemoving] = useState<{ item: AdminContentItem; how: 'archive' | 'delete' } | null>(null);

  const query = sectionsQuery(info.type);
  const list = useQuery(query);
  const isLabel = info.type === 'dashboard_widget' || info.type === 'nav_item';
  // Dashboard blocks and header links can depend on a landing section or feature.
  const landing = useQuery({ ...sectionsQuery('section'), enabled: isLabel });
  const landingRows = landing.data ?? [];
  const isOn = (s: AdminContentItem) => isShown(s, landingRows);

  const all = list.data ?? [];
  const on = all.filter(isOn).length;
  const counts: Record<SectionFilter, number> = { all: all.length, on, off: all.length - on };
  const rows = filterSections(all, filter, search, landingRows);
  const filtered = filter !== 'all' || search.trim() !== '';

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'content'] });
    void queryClient.invalidateQueries({ queryKey: ['content', 'catalog'] });
    void queryClient.invalidateQueries({ queryKey: LIFECYCLE_KEY });
    void queryClient.invalidateQueries({ queryKey: PAGES_KEY });
  };
  const onError = (err: Error) => toast.error(err.message);

  const setEnabled = useMutation({
    mutationFn: ({ item, enabled }: { item: AdminContentItem; enabled: boolean }) => adminContentApi.update(item.id, sectionPatch(item, enabled)),
    onSuccess: (res, { enabled }) => {
      toast.success(`“${res.data.title}” is ${enabled ? 'enabled' : 'disabled'}`);
      setDisabling(null);
      // At once here; the lists are then read again.
      queryClient.setQueryData<AdminContentItem[]>(query.queryKey, (items) => items?.map((i) => (i.id === res.data.id ? res.data : i)));
      refresh();
    },
    onError,
  });
  const move = useMutation({
    mutationFn: ({ item, position }: { item: AdminContentItem; position: number; siblings: AdminContentItem[] }) => adminContentApi.moveTo(item.id, position),
    // The list shows the new order straight away; a refusal puts the saved one back (refresh).
    onMutate: async ({ item, position, siblings }) => {
      await queryClient.cancelQueries({ queryKey: query.queryKey });
      const next = siblings.filter((s) => s.id !== item.id);
      next.splice(position - 1, 0, item);
      const ids = new Set(siblings.map((s) => s.id));
      queryClient.setQueryData<AdminContentItem[]>(query.queryKey, (items) => {
        let i = 0;
        return items?.map((s) => (ids.has(s.id) ? next[i++]! : s));
      });
    },
    onError,
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: async ({ item, how }: { item: AdminContentItem; how: 'archive' | 'delete' }) => {
      if (how === 'archive') await adminContentApi.archive(item.id);
      else await lifecycleApi.trash({ kind: 'section', id: item.id });
    },
    onSuccess: (_res, { item, how }) => {
      toast.success(how === 'archive' ? `Archived “${item.title}”. Restore it from Archive.` : `Deleted “${item.title}”. It is in Trash / Deleted.`);
      setRemoving(null);
      refresh();
    },
    onError,
  });
  const busy = setEnabled.isPending || move.isPending || remove.isPending;

  const add = () => setAdding((a) => ({ open: true, time: a.time + 1 }));
  const typeInfo = CONTENT_TYPES.find((t) => t.type === info.type)!;
  const { noun, plural } = info;

  return (
    <section aria-labelledby="page-sections" className="min-w-0">
      {/* The rows show a move themselves; this says it to screen readers. */}
      <p role="status" className="sr-only">
        {move.isSuccess && `${move.variables.item.title} is now number ${move.variables.position}`}
      </p>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="page-sections" className="text-lg font-semibold tracking-tight text-foreground">
            {option.page ? 'Page sections' : plural[0]!.toUpperCase() + plural.slice(1)}
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">{info.hint}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {info.canAdd && (
            <button type="button" onClick={add} className={linkButton}>
              <Plus className="h-4 w-4" aria-hidden />
              Add section
            </button>
          )}
        </div>
      </div>

      {option.page && !option.page.enabled && (
        <p className="mb-4 flex items-start gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[13px] text-muted">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
          The page is disabled, so none of these show, whatever their own switch says. Changes here apply once you enable the page.
        </p>
      )}

      {list.isError ? (
        <ErrorState error={list.error} subject={plural} onRetry={() => list.refetch()} />
      ) : list.isLoading || (isLabel && landing.isLoading) ? (
        <div className="flex flex-col gap-2.5" role="status" aria-label={`Loading ${plural}`}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-[76px] animate-pulse rounded-2xl border border-border bg-surface" />
          ))}
        </div>
      ) : all.length === 0 ? (
        <EmptyState
          icon={LayoutTemplate}
          title={`No ${plural} yet`}
          description={`This page doesn’t have any ${plural} configured.`}
          action={
            info.canAdd && (
              <Button onClick={add}>
                <Plus className="h-4 w-4" aria-hidden />
                Add section
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="mb-3 flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div role="radiogroup" aria-label="Status" className="flex rounded-xl border border-border bg-surface p-1">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={filter === f.value}
                  onClick={() => setFilter(f.value)}
                  className={cn(
                    'inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
                    filter === f.value ? 'bg-accent/15 text-accent' : 'text-muted hover:text-foreground',
                  )}
                >
                  {f.label}
                  <span className="font-medium tabular-nums opacity-75">{counts[f.value]}</span>
                </button>
              ))}
            </div>
            <div className="relative min-w-0 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${plural}…`}
                aria-label={`Search ${plural}`}
                className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          {rows.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={`No matching ${plural}`}
              description={search.trim() ? 'Try another name or status.' : `Every one of these ${plural} is ${filter === 'off' ? 'on' : 'off'}.`}
              className="py-10"
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                  className={linkButton}
                >
                  Show all
                </button>
              }
            />
          ) : (
            <SortableSections
              items={rows}
              siblings={all}
              locked={filtered || busy}
              lockedHint={filtered ? 'Clear the search and filter to change the order' : undefined}
              isOn={isOn}
              onMove={(item, position) => move.mutate({ item, position, siblings: all })}
              render={(item) => (
                <SectionRow
                  item={item}
                  noun={noun}
                  busy={busy}
                  landing={landingRows}
                  onToggle={(enabled) => (enabled ? setEnabled.mutate({ item, enabled }) : setDisabling(item))}
                  onEdit={() => setEditing(item)}
                  // The Games blocks can't be archived here: that would be a second way to switch the feature off.
                  onRemove={info.type === 'section' && !sectionOwner(item) ? (how) => setRemoving({ item, how }) : undefined}
                />
              )}
            />
          )}

          {info.type === 'section' && (
            <p className="mt-4 text-xs text-muted">
              Archived and deleted sections can be restored from{' '}
              <Link href="/admin/archive" className="font-medium text-accent hover:underline">
                Archive
              </Link>{' '}
              and{' '}
              <Link href="/admin/trash" className="font-medium text-accent hover:underline">
                Trash / Deleted
              </Link>
              .
            </p>
          )}
        </>
      )}

      {isLabel ? (
        <LabelDialog item={editing} isNav={info.type === 'nav_item'} onClose={() => setEditing(null)} onSaved={refresh} />
      ) : (
        <ContentFormDialog info={typeInfo} item={editing} open={editing !== null} onClose={() => setEditing(null)} onSaved={refresh} />
      )}
      {info.canAdd && (
        <ContentFormDialog key={adding.time} info={typeInfo} item={null} page={option.title} open={adding.open} onClose={() => setAdding((a) => ({ ...a, open: false }))} onSaved={refresh} />
      )}
      <ConfirmDialog
        isOpen={disabling !== null}
        onClose={() => !setEnabled.isPending && setDisabling(null)}
        onConfirm={() => disabling && setEnabled.mutate({ item: disabling, enabled: false })}
        title={disabling ? `Disable ${disabling.title}${noun === 'section' || noun === 'link' ? ` ${noun}` : ''}?` : ''}
        description={disabling ? disableEffect(disabling) : ''}
        confirmLabel={`Disable ${noun}`}
        isLoading={setEnabled.isPending}
      />
      <ConfirmDialog
        isOpen={removing !== null}
        onClose={() => !remove.isPending && setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
        title={removing ? `${removing.how === 'archive' ? 'Archive' : 'Delete'} ${removing.item.title} section?` : ''}
        description={
          removing
            ? `${removeEffect(removing.item)} ${removing.how === 'archive' ? 'You can restore it from Archive.' : 'It moves to Trash / Deleted, where it can be restored.'}`
            : ''
        }
        confirmLabel={`${removing?.how === 'archive' ? 'Archive' : 'Delete'} section`}
        isDangerous={removing?.how !== 'archive'}
        isLoading={remove.isPending}
      />
    </section>
  );
}

function SectionRow({
  item,
  noun,
  busy,
  landing,
  onToggle,
  onEdit,
  onRemove,
}: {
  item: AdminContentItem;
  noun: string;
  busy: boolean;
  landing: readonly AdminContentItem[];
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
  onRemove?: (how: 'archive' | 'delete') => void;
}) {
  const enabled = isShown(item, landing);
  const owner = sectionOwner(item);
  const blocked = blockedBy(item, landing);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <h3 className={cn('min-w-0 break-words text-[15px] font-semibold', enabled ? 'text-foreground' : 'text-muted')}>{item.title}</h3>
        {item.description && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{item.description}</p>}
        {blocked && !owner && (
          <p className="mt-1 text-xs text-warning">
            {blocked.reason}{' '}
            <Link href={blocked.fix.href} className="font-semibold underline">
              Open {blocked.fix.label}
            </Link>
          </p>
        )}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2.5 sm:shrink-0 sm:flex-nowrap">
        <span className={cn('inline-flex h-6 w-14 items-center justify-center gap-1.5 rounded-md text-[11px] font-bold tracking-wide', enabled ? 'bg-success/10 text-success' : 'bg-surface-hover text-muted')}>
          <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', enabled ? 'bg-success' : 'bg-border-strong')} />
          {enabled ? 'ON' : 'OFF'}
        </span>
        {owner ? (
          <Link href={owner.href} aria-label={`Switch ${item.title} on or off in ${owner.label}`} className={linkButton}>
            {owner.label}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        ) : (
          <Toggle checked={enabled} onChange={onToggle} label={`${item.title} ${noun} enabled`} disabled={busy || blocked !== null} />
        )}
        <button type="button" onClick={onEdit} aria-label={`Edit ${item.title}`} className={cn(linkButton, 'ml-auto sm:ml-1')}>
          <PencilLine className="h-3.5 w-3.5" aria-hidden />
          Edit
        </button>
        {onRemove && (
          <DropdownMenu
            triggerLabel={`More actions for ${item.title}`}
            sheetTitle={item.title}
            items={[
              { label: 'Archive section', icon: <Archive className="h-4 w-4" />, onClick: () => onRemove('archive') },
              { label: 'Delete section', icon: <Trash2 className="h-4 w-4" />, onClick: () => onRemove('delete'), danger: true, divider: true },
            ]}
          />
        )}
      </div>
    </div>
  );
}
