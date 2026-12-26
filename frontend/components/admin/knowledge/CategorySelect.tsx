'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Loader2, Plus, Search, Settings2 } from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi, type CategoryOption, type KnowledgeCategory } from '@/lib/api/knowledge';
import { searchCategories } from '@/lib/knowledge/categorySearch';
import { useToast } from '@/lib/toast/ToastContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useDismiss } from '@/hooks/useDismiss';
import { cn } from '@/utils/cn';
import { POPOVER, opensUp } from './popover';

const CATEGORIES_KEY = [...KNOWLEDGE_KEY, 'categories'];

export function useKnowledgeCategories() {
  return useQuery({ queryKey: CATEGORIES_KEY, queryFn: async ({ signal }) => (await knowledgeApi.categories(signal)).data });
}

const errorText = (err: unknown) => (err instanceof Error && err.message ? err.message : 'Something went wrong');

interface Choice {
  key: string;
  label: string;
  note?: string;
  selected: boolean;
  /** An existing category's id ('' for all of them), or null for one that choosing creates. */
  id: string | null;
  description?: string;
  /** The "+ Create" row. */
  isNew?: boolean;
}

/**
 * A category picker with search: type a few letters, pick with the mouse or the arrow keys and Enter.
 * In the article form (`creatable`) it offers the existing categories and the server's ready-made ones,
 * which are created when chosen, and any other name can be created on the spot. In the list's toolbar
 * it offers existing ones only, after "all" (`allLabel`).
 */
export function CategorySelect({
  id,
  value,
  onChange,
  creatable,
  allLabel,
  invalid,
  className,
}: {
  id?: string;
  value: string;
  onChange: (id: string) => void;
  creatable?: boolean;
  allLabel?: string;
  invalid?: boolean;
  className?: string;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const listId = useId();
  const categories = useKnowledgeCategories();
  const offered = useQuery({
    queryKey: [...CATEGORIES_KEY, 'options'],
    queryFn: async ({ signal }) => (await knowledgeApi.categoryOptions(signal)).data,
    enabled: Boolean(creatable),
  });
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [search, setSearch] = useState('');
  const shown = useDebounce(search, 150);
  const [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const wrapper = useDismiss<HTMLDivElement>(open, () => setOpen(false));

  const current = categories.data?.find((c) => c.id === value);
  const source = creatable ? offered : categories;
  const all: CategoryOption[] = creatable ? (offered.data ?? []) : (categories.data ?? []).map((c) => ({ id: c.id, name: c.name, description: c.description, isEnabled: c.isEnabled, keywords: '' }));

  /** The rows for a search text. */
  const choicesFor = (text: string): Choice[] => {
    const name = text.trim().replace(/\s+/g, ' ');
    const exists = all.some((c) => c.name.toLowerCase() === name.toLowerCase());
    return [
      ...(allLabel && !name ? [{ key: 'all', label: allLabel, selected: !value, id: '' }] : []),
      ...searchCategories(all, text).map((c) => ({ key: c.id ?? `new:${c.name}`, label: c.name, note: c.isEnabled ? undefined : 'Disabled', selected: Boolean(c.id) && c.id === value, id: c.id, description: c.description })),
      ...(creatable && source.data && name && !exists ? [{ key: 'create', label: name, selected: false, id: null, isNew: true }] : []),
    ];
  };
  const choices = choicesFor(shown);
  const nothing = Boolean(source.data) && !choices.some((c) => !c.isNew);

  const show = () => {
    setSearch('');
    setActive(0);
    setUp(opensUp(wrapper.current, 380));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const create = useMutation({
    mutationFn: ({ name, description }: { name: string; description: string }) => knowledgeApi.createCategory({ name, description, isEnabled: true }),
    onSuccess: ({ data }) => {
      // Shown at once; the refetch fills in the rest.
      queryClient.setQueryData<KnowledgeCategory[]>(CATEGORIES_KEY, (list) => [...(list ?? []), { ...data, articles: 0, archived: 0, live: 0 }]);
      onChange(data.id);
      close();
    },
    onError: (err) => toast.error(errorText(err)),
    // Also after a refusal: another administrator may just have created it.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY }),
  });
  const pick = (c: Choice | undefined) => {
    if (!c || create.isPending) return;
    if (c.id === null) create.mutate({ name: c.label, description: c.description ?? '' });
    else {
      onChange(c.id);
      close();
    }
  };

  return (
    <div
      ref={wrapper}
      className={cn('relative', className)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          close();
        }
      }}
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <button
        ref={trigger}
        id={id}
        type="button"
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            show();
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Category: ${current?.name ?? allLabel ?? 'none chosen'}`}
        className={cn(
          'focus-ring-custom flex h-full w-full items-center gap-2 rounded-xl border bg-surface-elevated px-3.5 text-left text-sm outline-none transition focus-glow',
          creatable ? 'min-h-11' : 'min-h-10',
          invalid ? 'border-danger!' : 'border-border hover:border-border-strong',
        )}
      >
        <span className={cn('min-w-0 flex-1 truncate', current || allLabel ? 'text-foreground' : 'text-muted/70')}>{current?.name ?? allLabel ?? 'Choose a category'}</span>
        <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className={cn(POPOVER, 'inset-x-0 min-w-60 overflow-hidden', up ? 'bottom-full mb-1.5' : 'top-full mt-1.5')}>
          <div className="relative border-b border-border">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={choices[active] ? `${listId}-${active}` : undefined}
              aria-label="Search category"
              autoComplete="off"
              value={search}
              maxLength={60}
              onChange={(e) => (setSearch(e.target.value), setActive(0))}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  if (choices.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  // Enter straight after typing goes by what was typed, not by the list still on screen.
                  pick(search === shown ? choices[active] : choicesFor(search)[0]);
                }
              }}
              placeholder="Search category…"
              className="h-11 w-full bg-transparent pl-9 pr-3 text-sm text-foreground outline-none placeholder:text-muted/70"
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Categories" className="max-h-64 overflow-y-auto p-1">
            {source.isLoading && <li role="presentation" className="px-2.5 py-3 text-sm text-muted">Loading…</li>}
            {source.isError && <li role="presentation" className="px-2.5 py-3 text-sm text-danger">Categories could not be loaded.</li>}
            {nothing && <li role="presentation" className="px-2.5 py-3 text-sm text-muted">No categories found</li>}
            {choices.map((c, i) => (
              <li
                key={c.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={c.selected}
                ref={(el) => {
                  if (i === active) el?.scrollIntoView({ block: 'nearest' });
                }}
                onPointerMove={() => i !== active && setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                className={cn(
                  'flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors',
                  c.isNew ? 'font-medium text-accent-2' : c.selected ? 'font-medium text-foreground' : 'text-foreground-soft',
                  i === active ? 'bg-surface-hover' : c.selected && 'bg-accent/10',
                )}
              >
                {c.isNew && (create.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Plus aria-hidden className="h-4 w-4" />)}
                <span className="min-w-0 flex-1 truncate">{c.isNew ? `Create “${c.label}”` : c.label}</span>
                {c.note && <span className="text-xs text-subtle">{c.note}</span>}
                {c.selected && <Check aria-hidden className="h-4 w-4 text-accent-2" />}
              </li>
            ))}
          </ul>
          {creatable ? (
            !choices.some((c) => c.isNew) && <NewCategory busy={create.isPending} onCreate={(name) => create.mutate({ name, description: '' })} />
          ) : (
            <div className="border-t border-border px-3 py-2 text-xs font-medium">
              <Link href="/admin/knowledge/categories" className="inline-flex items-center gap-1 text-accent-2 hover:underline">
                <Settings2 aria-hidden className="h-3.5 w-3.5" /> Manage categories
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "+ Create new category" at the foot of the list, which becomes a name box. */
function NewCategory({ busy, onCreate }: { busy: boolean; onCreate: (name: string) => void }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const create = () => name.trim() && !busy && onCreate(name.trim());
  if (!naming) {
    return (
      <button type="button" onClick={() => setNaming(true)} className="flex min-h-11 w-full items-center gap-2 border-t border-border px-3.5 text-left text-sm font-medium text-accent-2 transition-colors hover:bg-surface-hover">
        <Plus aria-hidden className="h-4 w-4" /> Create new category
      </button>
    );
  }
  return (
    <div className="flex gap-2 border-t border-border p-2">
      <input
        autoFocus
        aria-label="New category name"
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            create();
          }
        }}
        placeholder="Category name"
        className="focus-glow h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none"
      />
      <button type="button" onClick={create} disabled={!name.trim() || busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-foreground disabled:opacity-50">
        {busy && <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />} Create
      </button>
    </div>
  );
}
