'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, Check, FolderTree, PencilLine, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi, type KnowledgeCategory } from '@/lib/api/knowledge';
import { useToast } from '@/lib/toast/ToastContext';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { Toggle } from '@/components/ui/Toggle';
import { IconButton } from '@/components/ui/IconButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/utils/cn';
import { TranslateButton } from '@/components/admin/TranslateButton';

const errorText = (err: unknown) => (err instanceof Error && err.message ? err.message : 'Something went wrong');

/**
 * /admin/knowledge/categories — the Knowledge Hub's sections (History, General Knowledge, Science,
 * Music, Culture, …): create, rename, describe, reorder and switch on / off. A disabled category hides
 * every article in it from visitors at once. Only an empty category can be deleted.
 */
export function CategoryManager() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const categories = useQuery({ queryKey: [...KNOWLEDGE_KEY, 'categories'], queryFn: async ({ signal }) => (await knowledgeApi.categories(signal)).data });
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string; description: string } | null>(null);
  const [deleting, setDeleting] = useState<KnowledgeCategory | null>(null);
  const [moving, setMoving] = useState(false);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: KNOWLEDGE_KEY });
  const onError = (err: unknown) => toast.error(errorText(err));

  const create = useMutation({
    mutationFn: () => knowledgeApi.createCategory({ name: name.trim(), description: description.trim(), isEnabled: true }),
    onSuccess: (res) => (toast.success(res.message ?? 'Category created'), setName(''), setDescription(''), refresh()),
    onError,
  });
  const suggested = useMutation({
    mutationFn: () => knowledgeApi.createSuggestedCategories(),
    onSuccess: (res) => (toast.success(res.message ?? 'Categories added'), refresh()),
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, ...input }: { id: string; name?: string; description?: string; order?: number; isEnabled?: boolean }) => knowledgeApi.updateCategory(id, input),
    onSuccess: (res) => (toast.success(res.message ?? 'Category saved'), setEditing(null), refresh()),
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => knowledgeApi.deleteCategory(id),
    onSuccess: () => (toast.success('Category deleted'), setDeleting(null), refresh()),
    onError: (err) => (onError(err), setDeleting(null)),
  });

  const list = categories.data ?? [];
  /** Moves a category one place, then numbers the whole list 0, 1, 2… (only changed ones are saved). */
  const move = async (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    setMoving(true);
    try {
      await Promise.all(next.map((c, order) => (c.order === order ? null : knowledgeApi.updateCategory(c.id, { order }))));
      refresh();
    } catch (err) {
      onError(err);
    } finally {
      setMoving(false);
    }
  };
  const busy = update.isPending || remove.isPending;

  return (
    <div className="space-y-6">
      <Link href="/admin/knowledge" className="inline-flex min-h-8 items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All articles
      </Link>
      <PageHeader icon={FolderTree} eyebrow="Knowledge Hub" title="Categories" description="Group articles into sections. Switching a category off hides all of its articles from visitors at once." />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="order-2 lg:order-1">
          {categories.isError ? (
            <ErrorState error={categories.error} onRetry={() => void categories.refetch()} subject="categories" />
          ) : categories.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-2xl" />
              ))}
            </div>
          ) : list.length === 0 ? (
            <EmptyState
              icon={FolderTree}
              title="No categories yet"
              description="Add your own, or start with a suggested set: History, General Knowledge, Science, Music and Culture."
              action={
                <Button onClick={() => suggested.mutate()} isLoading={suggested.isPending}>
                  <Sparkles className="h-4 w-4" /> Add suggested categories
                </Button>
              }
            />
          ) : (
            <ul className="space-y-2">
              {list.map((c, i) => (
                <li key={c.id} className={cn('rounded-2xl border border-border bg-surface p-4 shadow-card transition-opacity', !c.isEnabled && 'opacity-75')}>
                  {editing?.id === c.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        update.mutate({ id: c.id, name: editing.name.trim(), description: editing.description.trim() });
                      }}
                      className="space-y-2"
                    >
                      <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} maxLength={60} aria-label="Category name" autoFocus />
                      <Textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} maxLength={300} rows={2} aria-label="Category description" placeholder="Description (optional)" />
                      <TranslateButton value={editing.description} onChange={(description) => setEditing((now) => now && { ...now, description })} maxLength={300} />
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                          <X className="h-4 w-4" /> Cancel
                        </Button>
                        <Button type="submit" size="sm" variant="secondary" isLoading={update.isPending} disabled={!editing.name.trim()}>
                          <Check className="h-4 w-4" /> Save
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-stretch xl:flex-row xl:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                          {c.name}
                          <span className="text-xs font-normal text-subtle">/knowledge?category={c.slug}</span>
                        </p>
                        {c.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{c.description}</p>}
                        <p className="mt-1 text-xs text-subtle">
                          {c.articles} article{c.articles === 1 ? '' : 's'} · {c.live} visible to visitors
                          {c.archived > 0 && ` · ${c.archived} archived`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <label className="mr-2 flex items-center gap-2 text-xs font-medium text-foreground-soft">
                          {c.isEnabled ? 'Enabled' : 'Disabled'}
                          <Toggle checked={c.isEnabled} disabled={busy} onChange={(v) => update.mutate({ id: c.id, isEnabled: v })} label={`${c.isEnabled ? 'Disable' : 'Enable'} ${c.name}`} />
                        </label>
                        <IconButton label="Move up" onClick={() => void move(i, -1)} disabled={moving || i === 0}>
                          <ArrowUp className="h-4 w-4" />
                        </IconButton>
                        <IconButton label="Move down" onClick={() => void move(i, 1)} disabled={moving || i === list.length - 1}>
                          <ArrowDown className="h-4 w-4" />
                        </IconButton>
                        <IconButton label={`Edit ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name, description: c.description })}>
                          <PencilLine className="h-4 w-4" />
                        </IconButton>
                        <IconButton label={c.articles + c.archived ? `${c.name} has articles (archived included) — move or delete them first` : `Delete ${c.name}`} onClick={() => setDeleting(c)} disabled={c.articles + c.archived > 0} className="hover:text-danger">
                          <Trash2 className="h-4 w-4" />
                        </IconButton>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="order-1 space-y-4 lg:order-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) create.mutate();
            }}
            className="rounded-2xl border border-border bg-surface p-4 shadow-card"
          >
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Plus className="h-4 w-4 text-accent-2" /> New category
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <Label htmlFor="kc-name">Name</Label>
                <Input id="kc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Sports" />
              </div>
              <div>
                <Label htmlFor="kc-desc">Description</Label>
                <Textarea id="kc-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} rows={3} placeholder="Shown at the top of the category on /knowledge" />
                <TranslateButton value={description} onChange={setDescription} maxLength={300} />
              </div>
              <Button type="submit" className="w-full" isLoading={create.isPending} disabled={!name.trim()}>
                Create category
              </Button>
            </div>
          </form>
          {list.length > 0 && (
            <Button variant="secondary" className="h-auto! min-h-10 w-full whitespace-normal! py-2" onClick={() => suggested.mutate()} isLoading={suggested.isPending}>
              <Sparkles className="h-4 w-4" /> Add suggested categories
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        title={`Delete “${deleting?.name ?? ''}”?`}
        description="The category has no articles. Deleting it cannot be undone."
        confirmLabel="Delete category"
        isLoading={remove.isPending}
      />
    </div>
  );
}
