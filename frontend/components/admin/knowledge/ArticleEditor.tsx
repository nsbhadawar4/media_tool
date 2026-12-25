'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  ImageIcon,
  Info,
  Lightbulb,
  Link2,
  Milestone,
  Plus,
  Save,
  Send,
  Settings2,
  Star,
  Trash2,
  Undo2,
} from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi, type KnowledgeArticle, type KnowledgeArticleDraft, type KnowledgeBlock } from '@/lib/api/knowledge';
import { ApiError } from '@/lib/api/client';
import { draftFrom, emptyDraft, previewOf, publishErrors, saveErrors, serverErrors, type FieldErrors } from '@/lib/knowledge/editor';
import { useToast } from '@/lib/toast/ToastContext';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Toggle } from '@/components/ui/Toggle';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { ArticleView } from '@/components/knowledge/ArticleView';
import { formatRelativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { BlockEditor } from './BlockEditor';
import { ChipsInput } from './ChipsInput';
import { CoverImagePicker } from './CoverImagePicker';
import { StatusBadge } from './KnowledgeList';

const errorText = (err: unknown) => (err instanceof Error && err.message ? err.message : 'Something went wrong');

/** /admin/knowledge/new and /admin/knowledge/<id>/edit. */
export function ArticleEditor({ id }: { id?: string }) {
  const article = useQuery({
    queryKey: [...KNOWLEDGE_KEY, 'article', id],
    queryFn: async ({ signal }) => (await knowledgeApi.get(id!, signal)).data,
    enabled: Boolean(id),
  });
  const categories = useQuery({ queryKey: [...KNOWLEDGE_KEY, 'categories'], queryFn: async ({ signal }) => (await knowledgeApi.categories(signal)).data });

  if (id && article.isError) return <ErrorState error={article.error} onRetry={() => void article.refetch()} subject="this article" />;
  if ((id && !article.data) || !categories.data) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-10 w-64 rounded-xl" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <Skeleton className="h-72 w-full rounded-2xl" />
            <Skeleton className="h-96 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      </div>
    );
  }
  // Keyed by the saved version, so a reload after saving elsewhere starts from what is stored.
  return <EditorForm key={article.data?.id ?? 'new'} saved={article.data ?? null} categories={categories.data} />;
}

function EditorForm({ saved, categories }: { saved: KnowledgeArticle | null; categories: Array<{ id: string; name: string; slug: string; isEnabled: boolean }> }) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const initial = useMemo(() => (saved ? draftFrom(saved) : emptyDraft(categories.length === 1 ? categories[0].id : '')), [saved, categories]);
  const [draft, setDraft] = useState<KnowledgeArticleDraft>(initial);
  const [baseline, setBaseline] = useState(() => JSON.stringify(initial));
  const [current, setCurrent] = useState<KnowledgeArticle | null>(saved);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [preview, setPreview] = useState(false);
  const dirty = JSON.stringify(draft) !== baseline;
  const status = current?.status ?? 'draft';
  const category = categories.find((c) => c.id === draft.category) ?? null;

  const set = <K extends keyof KnowledgeArticleDraft>(key: K, value: KnowledgeArticleDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (errors[key as string]) {
      setErrors((e) => {
        const next = { ...e };
        delete next[key as string];
        return next;
      });
    }
  };
  /** Content changes apply to the latest draft (an image upload may finish after other edits). */
  const setBlocks = (update: (current: KnowledgeBlock[]) => KnowledgeBlock[]) => {
    setDraft((d) => ({ ...d, content: update(d.content) }));
    if (errors.content) {
      setErrors((e) => {
        const next = { ...e };
        delete next.content;
        return next;
      });
    }
  };
  const notify = (message: string, kind?: 'error') => (kind === 'error' ? toast.error(message) : toast.success(message));

  // Leaving with unsaved changes asks first: closing the tab or reloading, and following an in-app
  // link (the sidebar, breadcrumbs, "All articles"), which the browser's own prompt does not cover.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const guardLinks = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin || (to.pathname === window.location.pathname && to.search === window.location.search)) return;
      if (!window.confirm('You have unsaved changes. Leave without saving?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guardLinks, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guardLinks, true);
    };
  }, [dirty]);

  // The latest draft, for answers that arrive after the admin kept typing.
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);

  /**
   * Takes the server's copy of the article. If the admin edited while the request was in flight
   * (`sent` no longer matches the screen), their newer edits stay and remain "unsaved"; otherwise the
   * stored version replaces the draft. Block keys carry over so nothing on screen re-mounts.
   */
  const accept = (a: KnowledgeArticle, message?: string, sent?: string) => {
    const now = latest.current;
    const stored = draftFrom(a);
    if (stored.content.length === now.content.length) stored.content = stored.content.map((b, i) => ({ ...b, key: now.content[i].key ?? b.key }));
    setCurrent(a);
    setBaseline(JSON.stringify(stored));
    if (sent === undefined || JSON.stringify(now) === sent) {
      setDraft(stored);
      setErrors({});
    }
    queryClient.setQueryData([...KNOWLEDGE_KEY, 'article', a.id], a);
    void queryClient.invalidateQueries({ queryKey: KNOWLEDGE_KEY, predicate: (q) => q.queryKey[2] !== 'article' && q.queryKey[2] !== 'image-suggestions' });
    if (message) toast.success(message);
  };
  const fail = (err: unknown) => {
    if (err instanceof ApiError) {
      const fields = serverErrors(err.details);
      const first = Object.values(fields)[0];
      if (first) {
        setErrors(fields);
        // Not every field has a place for its message on screen (timeline, facts…): name the first one.
        return toast.error(`${errorText(err)} — ${first}`);
      }
    }
    toast.error(errorText(err));
  };

  const save = useMutation({
    mutationFn: async (intent: 'draft' | 'publish' | 'save') => {
      const problems = intent === 'publish' || (intent === 'save' && status === 'published') ? publishErrors(draft) : saveErrors(draft);
      if (Object.keys(problems).length) {
        setErrors(problems);
        throw new Error(intent === 'publish' ? 'Finish the highlighted fields before publishing' : 'Fix the highlighted fields');
      }
      const sent = JSON.stringify(draft);
      if (!current) {
        const res = await knowledgeApi.create(draft, intent === 'publish' ? 'published' : 'draft');
        return { article: res.data, message: res.message, created: true, sent };
      }
      // Publishing saves pending edits first, so what goes live is what is on screen.
      const saved = dirty || intent !== 'publish' ? await knowledgeApi.update(current.id, draft) : null;
      if (intent !== 'publish') return { article: saved!.data, message: saved!.message, created: false, sent };
      try {
        const res = await knowledgeApi.publish(current.id);
        return { article: res.data, message: res.message, created: false, sent };
      } catch (err) {
        // The edits were saved even though publishing was refused: show them as saved.
        if (saved) accept(saved.data, undefined, sent);
        throw err;
      }
    },
    onSuccess: ({ article, message, created, sent }) => {
      accept(article, message, sent);
      if (created) router.replace(`/admin/knowledge/${article.id}/edit`);
    },
    onError: fail,
  });
  const lifecycle = useMutation({
    mutationFn: async (kind: 'unpublish' | 'restore') => {
      const sent = JSON.stringify(draft);
      if (kind === 'restore') return { res: await knowledgeApi.restore(current!.id), sent };
      if (!dirty) return { res: await knowledgeApi.unpublish(current!.id), sent };
      // Unpublishing keeps what is on screen. It goes back to draft first, so the pending edits are
      // saved under draft rules (an unfinished description no longer blocks taking it offline).
      const problems = saveErrors(draft);
      if (Object.keys(problems).length) {
        setErrors(problems);
        throw new Error('Fix the highlighted fields');
      }
      const down = await knowledgeApi.unpublish(current!.id);
      try {
        return { res: await knowledgeApi.update(current!.id, draft), sent, message: down.message };
      } catch (err) {
        accept(down.data);
        setDraft(JSON.parse(sent) as KnowledgeArticleDraft);
        throw err;
      }
    },
    onSuccess: ({ res, sent, message }: { res: { data: KnowledgeArticle; message?: string }; sent: string; message?: string }) => accept(res.data, message ?? res.message, sent),
    onError: fail,
  });
  const busy = save.isPending || lifecycle.isPending;
  const publishable = Object.keys(publishErrors(draft)).length === 0;

  const actions = (
    <>
      {status === 'published' ? (
        <>
          <Button className="w-full" onClick={() => save.mutate('save')} isLoading={save.isPending} disabled={busy || !dirty}>
            <Save className="h-4 w-4" />
            {dirty ? 'Save changes' : 'Saved'}
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => lifecycle.mutate('unpublish')} disabled={busy}>
            <Undo2 className="h-4 w-4" /> Unpublish
          </Button>
        </>
      ) : status === 'archived' ? (
        <>
          <Button className="w-full" onClick={() => lifecycle.mutate('restore')} isLoading={lifecycle.isPending} disabled={busy || dirty}>
            <ArchiveRestore className="h-4 w-4" /> Restore as draft
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => save.mutate('save')} disabled={busy || !dirty}>
            <Save className="h-4 w-4" /> Save changes
          </Button>
        </>
      ) : (
        <>
          <Button className="w-full" onClick={() => save.mutate('publish')} isLoading={save.isPending && save.variables === 'publish'} disabled={busy}>
            <Send className="h-4 w-4" /> Publish
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => save.mutate('draft')} isLoading={save.isPending && save.variables === 'draft'} disabled={busy || (!dirty && Boolean(current))}>
            <Save className="h-4 w-4" /> {current && !dirty ? 'Draft saved' : 'Save draft'}
          </Button>
        </>
      )}
    </>
  );

  return (
    <div className="pb-28 xl:pb-0">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link href="/admin/knowledge" className="mb-2 inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> All articles
          </Link>
          <h1 className="brand-title truncate text-[26px] leading-tight text-foreground sm:text-[32px]">{current ? draft.title || 'Untitled article' : 'Add Article'}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <StatusBadge status={status} />
            {current && !current.isEnabled && <span className="rounded-md bg-surface-hover px-1.5 py-0.5 font-medium">Disabled</span>}
            {dirty ? (
              <span className="inline-flex items-center gap-1 text-warning">
                <AlertTriangle className="h-3.5 w-3.5" /> Unsaved changes
              </span>
            ) : current ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Saved {formatRelativeTime(current.updatedAt)}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPreview(true)}>
            <Eye className="h-4 w-4" /> Preview
          </Button>
          {current?.status === 'published' && current.isEnabled && category?.isEnabled && (
            <a href={`/history/${current.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 text-xs font-medium text-foreground hover:bg-surface-hover">
              <ExternalLink className="h-4 w-4" /> View live
            </a>
          )}
        </div>
      </div>

      {status === 'archived' && (
        <Notice tone="warning">This article is archived — visitors can&apos;t see it. Restore it as a draft to publish it again.</Notice>
      )}
      {status === 'published' && (!draft.isEnabled || (category && !category.isEnabled)) && (
        <Notice tone="warning">{!draft.isEnabled ? 'Published but disabled — visitors don’t see it until you enable it.' : `Published, but the “${category?.name}” category is disabled — its articles are hidden.`}</Notice>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <Section icon={Info} title="Basic information" description="What the article is about and when it happened.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" required error={errors.title} className="sm:col-span-2" htmlFor="ka-title">
                <Input id="ka-title" value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. World War II" maxLength={200} aria-invalid={Boolean(errors.title)} className="text-base font-medium" />
              </Field>
              <Field label="Short description" error={errors.shortDescription} className="sm:col-span-2" htmlFor="ka-short" hint={`${draft.shortDescription.length}/500 · shown on the article card and at the top of the page`}>
                <Textarea id="ka-short" value={draft.shortDescription} onChange={(e) => set('shortDescription', e.target.value)} rows={3} maxLength={500} placeholder="One or two sentences that sum it up" aria-invalid={Boolean(errors.shortDescription)} />
              </Field>
              <Field label="Category" required error={errors.category} htmlFor="ka-category">
                {categories.length ? (
                  <Select
                    id="ka-category"
                    aria-label="Category"
                    value={draft.category}
                    onChange={(e) => set('category', e.target.value)}
                    options={[{ label: 'Choose a category', value: '' }, ...categories.map((c) => ({ label: c.isEnabled ? c.name : `${c.name} (disabled)`, value: c.id }))]}
                    className="h-11 w-full text-sm"
                    aria-invalid={Boolean(errors.category)}
                  />
                ) : (
                  <Link href="/admin/knowledge/categories" className="flex h-11 items-center gap-2 rounded-xl border border-dashed border-border-strong px-3 text-sm font-medium text-accent-2 hover:bg-accent/5">
                    <Plus className="h-4 w-4" /> Create a category first
                  </Link>
                )}
              </Field>
              <Field label="Sub-category" htmlFor="ka-sub" hint="Optional, e.g. World Wars, Freedom Struggle, Bollywood">
                <Input id="ka-sub" value={draft.subCategory} onChange={(e) => set('subCategory', e.target.value)} maxLength={80} placeholder="Optional" />
              </Field>
              <Field label="Event / history date" htmlFor="ka-date" hint="Used for sorting and filtering" error={errors.eventDate}>
                <div className="relative">
                  <CalendarDays aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <Input id="ka-date" type="date" value={draft.eventDate} onChange={(e) => set('eventDate', e.target.value)} className="pl-9" />
                </div>
              </Field>
              <Field label="Date as shown" htmlFor="ka-datelabel" hint="Optional, e.g. 1939 – 1945 or 6 & 9 August 1945">
                <Input id="ka-datelabel" value={draft.eventDateLabel} onChange={(e) => set('eventDateLabel', e.target.value)} maxLength={120} placeholder="Leave empty to show the date" />
              </Field>
              <Field label="Location" htmlFor="ka-location" className="sm:col-span-2">
                <Input id="ka-location" value={draft.location} onChange={(e) => set('location', e.target.value)} maxLength={200} placeholder="e.g. Hiroshima and Nagasaki, Japan" />
              </Field>
            </div>
          </Section>

          <Section icon={ImageIcon} title="Cover image" description="Upload your own, or choose a suggested picture that matches the title.">
            <CoverImagePicker
              title={draft.title}
              value={{ coverImage: draft.coverImage, imageAlt: draft.imageAlt, imageCredit: draft.imageCredit }}
              onChange={(update) => setDraft((d) => ({ ...d, ...update({ coverImage: d.coverImage, imageAlt: d.imageAlt, imageCredit: d.imageCredit }) }))}
              notify={notify}
            />
          </Section>

          <Section icon={FileText} title="Main content" description="The full article. Add paragraphs, headings, lists, quotes, images and tables.">
            <BlockEditor blocks={draft.content} onChange={(update) => setBlocks(update)} error={errors.content} notify={notify} />
          </Section>

          <Section icon={Lightbulb} title="People & important facts" description="Shown beside the article.">
            <div className="space-y-5">
              <Field label="People involved" htmlFor="ka-people" hint="Press Enter after each name">
                <ChipsInput id="ka-people" values={draft.people} onChange={(v) => set('people', v)} placeholder="e.g. Mahatma Gandhi" max={50} maxLength={120} />
              </Field>
              <div>
                <Label>Important facts</Label>
                <ListEditor items={draft.importantFacts} onChange={(v) => set('importantFacts', v)} placeholder="A key fact worth remembering" max={50} />
              </div>
              <Field label="Tags" htmlFor="ka-tags" hint="Help visitors find related articles">
                <ChipsInput id="ka-tags" values={draft.tags} onChange={(v) => set('tags', v.map((t) => t.toLowerCase()))} placeholder="e.g. war, india, 1945" max={30} maxLength={40} prefix="#" />
              </Field>
            </div>
          </Section>

          <Section icon={Milestone} title="Timeline" description="Optional: key moments in order — shown as a visual timeline.">
            <TimelineEditor entries={draft.timeline} onChange={(v) => set('timeline', v)} />
          </Section>

          <Section icon={Link2} title="Source" description="Where the information comes from.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Source name" htmlFor="ka-source">
                <Input id="ka-source" value={draft.source} onChange={(e) => set('source', e.target.value)} maxLength={300} placeholder="e.g. National Archives of India" />
              </Field>
              <Field label="Source link" htmlFor="ka-sourceurl" error={errors.sourceUrl}>
                <Input id="ka-sourceurl" type="url" value={draft.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} maxLength={2000} placeholder="https://…" aria-invalid={Boolean(errors.sourceUrl)} />
              </Field>
            </div>
          </Section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-card">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Settings2 className="h-4 w-4 text-accent-2" /> Publishing
            </p>
            <div className="mt-4 space-y-4">
              <SwitchRow label="Enabled" description={draft.isEnabled ? 'Visible to visitors once published' : 'Hidden from visitors, whatever its status'} checked={draft.isEnabled} onChange={(v) => set('isEnabled', v)} />
              <SwitchRow
                label="Featured"
                icon={<Star className={cn('h-3.5 w-3.5', draft.featured ? 'fill-warning text-warning' : 'text-muted')} />}
                description={status === 'archived' ? 'Archived articles cannot be featured' : 'Highlighted at the top of /history'}
                checked={draft.featured}
                onChange={(v) => set('featured', v)}
                disabled={status === 'archived'}
              />
            </div>
            <div className="mt-5 hidden space-y-2 xl:block">{actions}</div>
            {status !== 'published' && status !== 'archived' && !publishable && (
              <p className="mt-3 hidden text-xs text-muted xl:block">To publish: a title, category, short description and some content.</p>
            )}
          </div>
          {current && (
            <dl className="hidden space-y-2 rounded-2xl border border-border bg-surface p-4 text-xs xl:block">
              <Meta label="Address" value={`/history/${current.slug}`} />
              <Meta label="Created" value={new Date(current.createdAt).toLocaleString()} />
              {current.publishedAt && <Meta label="Published" value={new Date(current.publishedAt).toLocaleString()} />}
              <Meta label="Reading time" value={`${current.readingMinutes} min`} />
            </dl>
          )}
        </aside>
      </div>

      {/* Phones and tablets: the actions stay in reach at the bottom. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 p-3 backdrop-blur xl:hidden" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}>
        <div className="mx-auto flex max-w-3xl gap-2 [&>button]:flex-1">{actions}</div>
      </div>

      <Modal isOpen={preview} onClose={() => setPreview(false)} size="xl" title="Preview">
        <div className="max-h-[75vh] overflow-y-auto pr-1">
          <ArticleView article={previewOf(draft, category ? { name: category.name, slug: category.slug } : null)} preview />
        </div>
      </Modal>
    </div>
  );
}

function Section({ icon: Icon, title, description, children }: { icon: typeof Info; title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-card sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent-2">
          <Icon className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          {description && <p className="text-sm text-muted">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, required, error, hint, className, htmlFor, children }: { label: string; required?: boolean; error?: string; hint?: string; className?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </Label>
      {children}
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-danger">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1 text-xs text-subtle">{hint}</p>
      )}
    </div>
  );
}

function Notice({ tone, children }: { tone: 'warning'; children: ReactNode }) {
  return (
    <div role="status" className={cn('mb-5 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm', tone === 'warning' && 'border-warning/30 bg-warning/5 text-foreground')}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      {children}
    </div>
  );
}

function SwitchRow({ label, description, checked, onChange, disabled, icon }: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; icon?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          {icon}
          {label}
        </p>
        <p className="text-xs text-muted">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} disabled={disabled} />
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="truncate text-right font-medium text-foreground-soft" title={value}>
        {value}
      </dd>
    </div>
  );
}

function ListEditor({ items, onChange, placeholder, max }: { items: string[]; onChange: (v: string[]) => void; placeholder: string; max: number }) {
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[11px] font-bold text-accent-2">{i + 1}</span>
          <Input value={item} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} placeholder={placeholder} maxLength={500} aria-label={`Fact ${i + 1}`} className="py-2" />
          <IconButton label={`Remove fact ${i + 1}`} onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <Trash2 className="h-4 w-4" />
          </IconButton>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, ''])} disabled={items.length >= max} className="inline-flex items-center gap-1 text-sm font-medium text-accent-2 hover:underline disabled:opacity-40">
        <Plus className="h-4 w-4" /> Add a fact
      </button>
    </div>
  );
}

function TimelineEditor({ entries, onChange }: { entries: KnowledgeArticleDraft['timeline']; onChange: (v: KnowledgeArticleDraft['timeline']) => void }) {
  const update = (i: number, patch: Partial<KnowledgeArticleDraft['timeline'][number]>) => onChange(entries.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= entries.length) return;
    const next = [...entries];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {entries.length > 0 && (
        <ol className="relative space-y-3 border-l-2 border-accent-2/30 pl-5">
          {entries.map((e, i) => (
            <li key={i} className="relative rounded-xl border border-border bg-surface-elevated/60 p-3">
              <span aria-hidden className="absolute -left-[27px] top-5 h-3 w-3 rounded-full border-2 border-accent-2 bg-background" />
              <div className="grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)_auto]">
                <Input value={e.date} onChange={(ev) => update(i, { date: ev.target.value })} placeholder="1945" maxLength={60} aria-label={`Step ${i + 1} date`} className="py-2" />
                <Input value={e.title} onChange={(ev) => update(i, { title: ev.target.value })} placeholder="What happened" maxLength={200} aria-label={`Step ${i + 1} title`} className="py-2" />
                <div className="flex justify-end gap-0.5">
                  <IconButton label="Move up" onClick={() => move(i, -1)} disabled={i === 0}>
                    <ArrowUp className="h-4 w-4" />
                  </IconButton>
                  <IconButton label="Move down" onClick={() => move(i, 1)} disabled={i === entries.length - 1}>
                    <ArrowDown className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={`Remove step ${i + 1}`} onClick={() => onChange(entries.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
                <Textarea value={e.description} onChange={(ev) => update(i, { description: ev.target.value })} placeholder="Details (optional)" rows={2} maxLength={1000} aria-label={`Step ${i + 1} details`} className="sm:col-span-3" />
              </div>
            </li>
          ))}
        </ol>
      )}
      <button type="button" onClick={() => onChange([...entries, { date: '', title: '', description: '' }])} disabled={entries.length >= 100} className="inline-flex items-center gap-1 rounded-xl border border-dashed border-border-strong px-3 py-2 text-sm font-medium text-accent-2 hover:bg-accent/5 disabled:opacity-40">
        <Plus className="h-4 w-4" /> Add a timeline step
      </button>
    </div>
  );
}
