'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, ArchiveRestore, ArrowDown, ArrowLeft, ArrowUp, CalendarSearch, CheckCircle2, ChevronDown, ExternalLink, Eye, FilePenLine, Globe, Languages, Loader2, Plus, Save, Send, Trash2 } from 'lucide-react';
import { KNOWLEDGE_KEY, knowledgeApi, type KnowledgeArticle, type KnowledgeArticleDraft } from '@/lib/api/knowledge';
import { LIFECYCLE_KEY } from '@/lib/api/contentLifecycle';
import { ApiError } from '@/lib/api/client';
import { eventWhen } from '@/lib/knowledge/dates';
import { isDay } from '@/lib/knowledge/calendar';
import { generatedBlocks } from '@/lib/knowledge/richText';
import { blockHasContent, dateErrors, draftFrom, emptyDraft, isHindi, previewOf, publishErrors, saveErrors, serverErrors, wordsOf, type FieldErrors } from '@/lib/knowledge/editor';
import { useToast } from '@/lib/toast/ToastContext';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { Toggle } from '@/components/ui/Toggle';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/ErrorState';
import { ArticleView } from '@/components/knowledge/ArticleView';
import { LanguageSwitch, type ArticleLanguage } from '@/components/knowledge/LanguageSwitch';
import { formatRelativeTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { CategorySelect, useKnowledgeCategories } from './CategorySelect';
import { ChipsInput } from './ChipsInput';
import { DateField } from './DateField';
import { DescriptionEditor, EDITOR_BUTTON, type WriterText } from './DescriptionEditor';
import { ImagePicker } from './ImagePicker';
import { LocationField } from './LocationField';
import { StatusBadge } from './StatusBadge';
import { TitleField } from './TitleField';

type Visibility = 'draft' | 'published';
const VISIBILITY_OPTIONS = [
  { value: 'draft', label: 'Draft', hint: 'Only administrators can see it.', icon: FilePenLine },
  { value: 'published', label: 'Published', hint: 'Visitors can read it on the Knowledge page.', icon: Globe },
] as const;
const errorText = (err: unknown) => (err instanceof Error && err.message ? err.message : 'Something went wrong');
/** Where a field's error takes the admin, in page order. */
const FIELD_ID: Record<string, string> = { title: 'ka-title', images: 'ka-images', content: 'ka-description', contentHi: 'ka-description-hi', category: 'ka-category', eventDate: 'ka-date', endDate: 'ka-enddate', eventDateLabel: 'ka-datelabel', location: 'ka-location', people: 'ka-people', tags: 'ka-tags', source: 'ka-source', sourceUrl: 'ka-sourceurl' };

const LANGUAGE_BUTTON = cn(EDITOR_BUTTON, 'border border-border bg-surface text-foreground hover:border-border-strong hover:bg-surface-hover');
const TRANSLATE_AGAIN: WriterText = {
  label: 'Translate again',
  busy: 'Translating…',
  note: 'Translating the English description — up to a minute.',
  confirmTitle: 'Translate again?',
  confirmText: 'The Hindi text you have now, with any changes you made to it, will be replaced by a new translation of the English description. Undo brings it back.',
  confirmLabel: 'Translate',
};

/** /admin/knowledge/new and /admin/knowledge/<id>/edit. */
export function ArticleEditor({ id }: { id?: string }) {
  const article = useQuery({
    queryKey: [...KNOWLEDGE_KEY, 'article', id],
    queryFn: async ({ signal }) => (await knowledgeApi.get(id!, signal)).data,
    enabled: Boolean(id),
  });

  if (id && article.isError) return <ErrorState error={article.error} onRetry={() => void article.refetch()} subject="this article" />;
  if (id && !article.data) {
    return (
      <div className="w-full space-y-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-10 w-64 rounded-xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }
  return <EditorForm key={article.data?.id ?? 'new'} saved={article.data ?? null} />;
}

const snapshot = (draft: KnowledgeArticleDraft, visibility: Visibility) => JSON.stringify([draft, visibility]);
type Dates = Pick<KnowledgeArticleDraft, 'eventDate' | 'endDate' | 'eventDateLabel'>;
const NO_DATES: Dates = { eventDate: '', endDate: '', eventDateLabel: '' };
const datesOf = (d: Dates) => [d.eventDate, d.endDate, d.eventDateLabel].join('|');
const visibilityOf = (a: KnowledgeArticle | null): Visibility => (a?.status === 'published' ? 'published' : 'draft');

function EditorForm({ saved }: { saved: KnowledgeArticle | null }) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const categories = useKnowledgeCategories();
  const initial = useMemo(() => (saved ? draftFrom(saved) : emptyDraft()), [saved]);
  const [draft, setDraft] = useState<KnowledgeArticleDraft>(initial);
  const [visibility, setVisibility] = useState<Visibility>(visibilityOf(saved));
  const [baseline, setBaseline] = useState(() => snapshot(initial, visibilityOf(saved)));
  const [current, setCurrent] = useState<KnowledgeArticle | null>(saved);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [preview, setPreview] = useState(false);
  const [archiving, setArchiving] = useState(false);
  /** The last title taken from the suggestions. */
  const [chosenTitle, setChosenTitle] = useState('');
  const [browsingTitles, setBrowsingTitles] = useState(false);
  /** Pictures still being copied: a save now would leave them out. */
  const [addingImages, setAddingImages] = useState(0);
  const [dateSearch, setDateSearch] = useState<{ state: 'busy' | 'found' | 'none' | 'failed'; text: string } | null>(null);
  /** Once an article has a date in words, its field stays. */
  const [wordedDate, setWordedDate] = useState(Boolean(initial.eventDateLabel));
  /** The description being shown: the original, or its Hindi translation. */
  const [language, setLanguage] = useState<ArticleLanguage>('en');
  const [translating, setTranslating] = useState(false);
  const now = snapshot(draft, visibility);
  const dirty = now !== baseline;
  const status = current?.status ?? 'draft';
  const archived = status === 'archived';
  /** Back to the list this article is on. */
  const savedDraft = current?.status === 'draft';
  const listHref = savedDraft ? '/admin/knowledge/drafts' : '/admin/knowledge';
  const category = categories.data?.find((c) => c.id === draft.category) ?? null;
  // Two complete dates in the wrong order are pointed out at once; an unfinished one when it is left.
  const dates = isDay(draft.eventDate) && isDay(draft.endDate) ? dateErrors(draft) : {};
  const checkDates = () => setErrors((e) => ({ ...e, ...dateErrors(draft) }));
  const when = isDay(draft.endDate) && isDay(draft.eventDate) && !dates.endDate ? eventWhen({ eventDate: draft.eventDate, endDate: draft.endDate, eventDateLabel: '' }) : '';
  // Seldom used extras: shown only for an article that already has them, so nothing it holds is out of reach.
  const extras = Boolean(initial.timeline.length || initial.featured);

  const set = <K extends keyof KnowledgeArticleDraft>(key: K, value: KnowledgeArticleDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    // What was said about the dates found no longer describes a date changed by hand.
    if (key in NO_DATES) setDateSearch((s) => (s?.state === 'busy' ? s : null));
    setErrors((e) => {
      // The two dates are checked against each other.
      const keys = key === 'eventDate' || key === 'endDate' || key === 'eventDateLabel' ? ['eventDate', 'endDate'] : [key as string];
      return keys.some((k) => e[k]) ? Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))) : e;
    });
  };
  const notify = (message: string, kind?: 'error') => (kind === 'error' ? toast.error(message) : toast.success(message));

  // Leaving with unsaved changes asks first: closing the tab or reloading, and following an in-app
  // link (the sidebar, breadcrumbs, Cancel), which the browser's own prompt does not cover.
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

  // The latest state, for answers that arrive after the admin kept typing.
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
  }, [now]);

  // The title and pictures as they are when a generated description arrives.
  const asked = useRef(draft);
  useEffect(() => {
    asked.current = draft;
  }, [draft]);

  /** The title the dates were last looked up for, the dates that were filled in, and the latest lookup. */
  const datesFor = useRef(initial.title.trim());
  const filled = useRef('');
  const lookup = useRef(0);
  /**
   * Fills in when the title's subject began and ended. On its own it never touches dates the admin
   * entered, only empty ones or those it filled in for an earlier title; `replace` is the button.
   */
  const findDates = async (description: string, replace = false) => {
    const title = asked.current.title.trim();
    const mine = () => datesOf(asked.current) === datesOf(NO_DATES) || datesOf(asked.current) === filled.current;
    if (!replace && !mine()) return;
    const turn = ++lookup.current;
    datesFor.current = title;
    const put = (dates: Dates) => {
      filled.current = datesOf(dates);
      setDraft((d) => ({ ...d, ...dates }));
      setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in NO_DATES))));
    };
    // Dates of the previous title must not stay while the new ones are looked up.
    if (!replace && filled.current && datesOf(asked.current) !== datesOf(NO_DATES)) put(NO_DATES);
    setDateSearch({ state: 'busy', text: 'Looking up the dates for this title…' });
    try {
      const { data } = await knowledgeApi.findDates(title, description);
      if (turn !== lookup.current) return;
      // Changed while we were asking: a new title gets its own lookup, and typed dates stay.
      if (asked.current.title.trim() !== title || (!replace && !mine())) return setDateSearch(null);
      const { source, ...dates } = data;
      if (datesOf(dates) === datesOf(NO_DATES)) return setDateSearch({ state: 'none', text: 'No clear date was found for this title. You can enter one, or leave it empty.' });
      put(dates);
      if (dates.eventDateLabel) setWordedDate(true);
      const from = source ? `${source.name}: ${source.title}` : 'the description';
      setDateSearch({ state: 'found', text: dates.eventDateLabel ? `No exact day is known, so the date is given in words. From ${from}.` : `Filled in from ${from}. You can change or clear them.` });
    } catch (err) {
      if (turn === lookup.current) setDateSearch({ state: 'failed', text: `${errorText(err)} The dates are optional.` });
    }
  };
  // Once a title is settled (chosen, or typed and left), its dates are looked up.
  const titleSettled = useEffectEvent((title: string) => {
    if (title !== datesFor.current && !archived) void findDates(wordsOf(asked.current.content));
  });
  const settledTitle = browsingTitles ? '' : draft.title.trim();
  useEffect(() => {
    if (settledTitle.length < 3) return;
    const timer = setTimeout(() => titleSettled(settledTitle), 800);
    return () => clearTimeout(timer);
  }, [settledTitle]);

  const generateDescription = async () => {
    const title = draft.title.trim();
    try {
      const { data } = await knowledgeApi.generateDescription(title, draft.images);
      if (asked.current.title.trim() !== title) {
        toast.error('The title changed while the description was being written. Generate it again.');
        return null;
      }
      // The article the facts come from is the reference, unless the admin gave one.
      const { source } = data;
      if (source) setDraft((d) => (d.source.trim() || d.sourceUrl.trim() ? d : { ...d, source: `${source.name} — ${source.title}`, sourceUrl: source.url }));
      if (source) toast.success(`Description generated from ${source.name}: ${source.title}. Read it through before publishing.`);
      else toast.error('Description generated, but no source was found to check it against. Verify its dates and facts before publishing.');
      if (data.unrelatedImages.length) toast.error(`Selected image ${data.unrelatedImages.map((i) => i + 1).join(', ')} may not match this title. Please check.`);
      // What was written may say when it happened, even where the title alone didn't.
      if (datesOf(asked.current) === datesOf(NO_DATES)) void findDates(wordsOf(data.blocks));
      return generatedBlocks(data.blocks);
    } catch (err) {
      toast.error(errorText(err));
      return null;
    }
  };

  /** The description as it is now, in Hindi (null: the admin was told why not). */
  const translate = async () => {
    setTranslating(true);
    try {
      const { data } = await knowledgeApi.translateDescription(draft.content);
      if (data.differences.length) toast.error(`Translated, but check these against the English text: ${data.differences.slice(0, 6).join(', ')}.`);
      else toast.success('Translated to Hindi. Read it through, then save.');
      return data.content;
    } catch (err) {
      toast.error(errorText(err));
      return null;
    } finally {
      setTranslating(false);
    }
  };
  const translateFirst = async () => {
    const contentHi = await translate();
    if (!contentHi) return;
    set('contentHi', contentHi);
    setLanguage('hi');
  };
  const hasHindi = draft.contentHi.some(blockHasContent);
  const canTranslate = !archived && draft.content.some(blockHasContent) && !isHindi(draft.content);

  const showErrors = (fields: FieldErrors) => {
    const first = Object.keys(FIELD_ID).find((k) => fields[k]);
    // The two descriptions share one place: the one to fix must be on the page before it is scrolled to.
    flushSync(() => {
      setErrors(fields);
      if (first === 'content') setLanguage('en');
      if (first === 'contentHi') setLanguage('hi');
    });
    if (!first) return;
    const el = document.getElementById(FIELD_ID[first]);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  };

  /**
   * Takes the server's copy of the article. If the admin edited while the request was in flight
   * (`sent` no longer matches the screen), their newer edits stay and remain "unsaved".
   */
  const accept = (a: KnowledgeArticle, message: string | undefined, sent: string) => {
    const stored = draftFrom(a);
    setCurrent(a);
    setBaseline(snapshot(stored, visibilityOf(a)));
    if (latest.current === sent) {
      setDraft(stored);
      setVisibility(visibilityOf(a));
      setErrors({});
    }
    queryClient.setQueryData([...KNOWLEDGE_KEY, 'article', a.id], a);
    void queryClient.invalidateQueries({ queryKey: KNOWLEDGE_KEY, predicate: (q) => q.queryKey[2] !== 'article' && q.queryKey[2] !== 'image-suggestions' });
    void queryClient.invalidateQueries({ queryKey: LIFECYCLE_KEY });
    if (message) toast.success(message);
  };
  const fail = (err: unknown) => {
    const fields = err instanceof ApiError ? serverErrors(err.details) : {};
    const first = Object.values(fields)[0];
    if (first) showErrors(fields);
    toast.error(first ? `${errorText(err)} — ${first}` : errorText(err));
  };

  const save = useMutation({
    mutationFn: async (as: Visibility) => {
      const sent = snapshot(draft, visibility);
      if (!current) return { res: await knowledgeApi.create(draft, as), created: true, sent };
      return { res: await knowledgeApi.update(current.id, draft, archived ? undefined : as), created: false, sent };
    },
    onSuccess: ({ res, created, sent }) => {
      accept(res.data, res.message, sent);
      if (created) router.replace(`/admin/knowledge/${res.data.id}/edit`);
    },
    onError: fail,
  });
  /** Checked here first, so what is missing is pointed out at once (the server checks the same). */
  const submit = (as: Visibility) => {
    const problems = as === 'published' ? publishErrors(draft) : saveErrors(draft);
    if (Object.keys(problems).length) {
      showErrors(problems);
      toast.error(as === 'published' ? 'Finish the highlighted fields before publishing' : 'Fix the highlighted fields');
      return;
    }
    save.mutate(as);
  };
  const lifecycle = useMutation({
    mutationFn: async (kind: 'archive' | 'restore') => ({ res: await (kind === 'archive' ? knowledgeApi.archive(current!.id) : knowledgeApi.restore(current!.id)), sent: now }),
    onSuccess: ({ res, sent }) => (accept(res.data, res.message, sent), setArchiving(false)),
    onError: (err) => (setArchiving(false), fail(err)),
  });
  const busy = save.isPending || lifecycle.isPending || translating || addingImages > 0;
  const saving = (as: Visibility) => save.isPending && save.variables === as;

  return (
    <div className="w-full">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <Link href={listHref} className="mb-1 inline-flex min-h-8 items-center gap-1.5 text-sm text-muted hover:text-foreground">
            <ArrowLeft aria-hidden className="h-4 w-4" /> {savedDraft ? 'Drafts' : 'Knowledge Articles'}
          </Link>
          <h1 className="brand-title truncate text-[26px] leading-tight text-foreground sm:text-[32px]">{current ? 'Edit Knowledge' : 'Add New Knowledge'}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            {current && <StatusBadge status={status} isEnabled={current.isEnabled} />}
            {current && dirty ? (
              <span className="inline-flex items-center gap-1 text-warning">
                <AlertTriangle aria-hidden className="h-3.5 w-3.5" /> Unsaved changes
              </span>
            ) : current ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 aria-hidden className="h-3.5 w-3.5 text-success" /> Saved {formatRelativeTime(current.updatedAt)}
              </span>
            ) : (
              'A past event, a person, a discovery — anything worth knowing.'
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" className="h-9" onClick={() => setPreview(true)}>
            <Eye aria-hidden className="h-4 w-4" /> Preview
          </Button>
          {current?.status === 'published' && current.isEnabled && current.category?.isEnabled && (
            <a href={`/knowledge/${current.slug}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 text-xs font-medium text-foreground hover:bg-surface-hover">
              <ExternalLink aria-hidden className="h-4 w-4" /> View live
            </a>
          )}
          {current && !archived && (
            <Button variant="ghost" size="sm" className="h-9" onClick={() => (dirty ? toast.error('Save your changes before archiving') : setArchiving(true))} disabled={busy}>
              <Archive aria-hidden className="h-4 w-4" /> Archive
            </Button>
          )}
        </div>
      </div>

      {archived && <Notice>This article is archived, so visitors can&apos;t see it. Restore it as a draft to publish it again.</Notice>}
      {status === 'published' && category && !category.isEnabled && <Notice>The “{category.name}” category is disabled, so visitors can&apos;t see this article.</Notice>}

      <div className="space-y-5">
        <Section title="Basic information">
          <Field label="Title" required error={errors.title} htmlFor="ka-title">
            <TitleField id="ka-title" value={draft.title} onChange={(v) => set('title', v)} onChoose={(v) => (set('title', v), setChosenTitle(v))} onBrowsing={setBrowsingTitles} invalid={Boolean(errors.title)} />
          </Field>
          <div>
            <ImagePicker title={draft.title} settled={chosenTitle} browsing={browsingTitles} value={draft.images} onChange={(update) => setDraft((d) => ({ ...d, images: update(d.images) }))} onAdding={setAddingImages} notify={notify} />
            <Hint error={errors.images} />
          </div>
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <p id="ka-description-label" className="text-[13px] font-medium text-foreground-soft">
                Description <span className="text-danger">*</span>
              </p>
              {(hasHindi || language === 'hi') && <LanguageSwitch value={language} onChange={setLanguage} disabled={translating} />}
            </div>
            {/* Stays mounted behind the Hindi one: its undo history, and a text still being generated, are kept. */}
            <div hidden={language !== 'en'}>
              <DescriptionEditor
                id="ka-description"
                labelledBy="ka-description-label"
                initial={initial.content}
                onChange={(content) => set('content', content)}
                generate={draft.title.trim().length >= 3 && !archived && !addingImages ? generateDescription : undefined}
                invalid={Boolean(errors.content)}
                locked={translating}
                lockedNote={TRANSLATE_AGAIN.note}
                actions={(writing) =>
                  hasHindi ? (
                    <button type="button" onClick={() => setLanguage('hi')} className={LANGUAGE_BUTTON}>
                      <Languages aria-hidden className="h-4 w-4" /> Read in Hindi
                    </button>
                  ) : canTranslate ? (
                    <button type="button" onClick={() => void translateFirst()} disabled={writing || translating} className={LANGUAGE_BUTTON}>
                      {translating ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Languages aria-hidden className="h-4 w-4" />}
                      {translating ? 'Translating…' : 'Translate to Hindi'}
                    </button>
                  ) : null
                }
              />
              <Hint error={errors.content}>Write what happened, in as much detail as you like.</Hint>
            </div>
            {language === 'hi' && (
              <div>
                <DescriptionEditor
                  id="ka-description-hi"
                  lang="hi"
                  labelledBy="ka-description-label"
                  initial={draft.contentHi}
                  onChange={(contentHi) => set('contentHi', contentHi)}
                  generate={canTranslate ? translate : undefined}
                  writer={TRANSLATE_AGAIN}
                  invalid={Boolean(errors.contentHi)}
                  actions={(writing) => (
                    <button type="button" onClick={() => setLanguage('en')} disabled={writing} className={LANGUAGE_BUTTON}>
                      <Languages aria-hidden className="h-4 w-4" /> Read in English
                    </button>
                  )}
                />
                <Hint error={errors.contentHi}>Readers can switch to this on the article’s page. If you change the English text, translate again. Left empty, it is translated when the first reader chooses Hindi.</Hint>
              </div>
            )}
          </div>
        </Section>

        <Section title="Details">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Category" required error={errors.category} htmlFor="ka-category" className="sm:col-span-2">
              <CategorySelect id="ka-category" value={draft.category} onChange={(v) => set('category', v)} creatable invalid={Boolean(errors.category)} />
            </Field>
            <Field label="Start Date" error={errors.eventDate ?? dates.eventDate} htmlFor="ka-date" hint="Optional — when it happened, or began.">
              <DateField id="ka-date" label="Start Date" value={draft.eventDate} onChange={(v) => set('eventDate', v)} onLeave={checkDates} invalid={Boolean(errors.eventDate ?? dates.eventDate)} describedBy="ka-date-hint" />
            </Field>
            <Field label="End Date" error={errors.endDate ?? dates.endDate} htmlFor="ka-enddate" hint="Optional — use this when the event continued for multiple days/years.">
              <DateField
                id="ka-enddate"
                label="End Date"
                value={draft.endDate}
                onChange={(v) => set('endDate', v)}
                onLeave={checkDates}
                min={isDay(draft.eventDate) ? draft.eventDate : undefined}
                openAt={draft.eventDate}
                invalid={Boolean(errors.endDate ?? dates.endDate)}
                describedBy="ka-enddate-hint"
              />
            </Field>
            <div className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 sm:col-span-2">
              <Button type="button" variant="secondary" size="sm" className="h-9" onClick={() => void findDates(wordsOf(draft.content), true)} disabled={archived || draft.title.trim().length < 3 || dateSearch?.state === 'busy'}>
                {dateSearch?.state === 'busy' ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <CalendarSearch aria-hidden className="h-4 w-4" />} Find dates
              </Button>
              <p role="status" className="min-w-0 flex-1 text-xs text-muted">
                {dateSearch?.text ?? 'Looks up when it began and ended from the title and description.'}
              </p>
            </div>
            {wordedDate && (
              <Field label="Date in words" error={errors.eventDateLabel} htmlFor="ka-datelabel" hint="For when the exact day isn’t known, e.g. 1556 – 1605 or c. 300 BCE." className="sm:col-span-2">
                <Input id="ka-datelabel" value={draft.eventDateLabel} onChange={(e) => set('eventDateLabel', e.target.value)} maxLength={120} placeholder="c. 300 BCE" />
              </Field>
            )}
            {when && <p className="-mt-2 text-sm font-medium text-foreground sm:col-span-2">{when}</p>}
            <Field label="Location" error={errors.location} htmlFor="ka-location" className="sm:col-span-2">
              <LocationField id="ka-location" value={draft} onChange={({ location, place }) => (set('location', location), set('place', place))} invalid={Boolean(errors.location)} />
            </Field>
            <Field label="People / Key Figures" error={errors.people} htmlFor="ka-people" hint="Optional — press Enter after each name.">
              <ChipsInput id="ka-people" values={draft.people} onChange={(v) => set('people', v)} placeholder="e.g. Albert Einstein" max={50} maxLength={120} />
            </Field>
            <Field label="Tags" error={errors.tags} htmlFor="ka-tags" hint="Optional — help readers find related articles.">
              <ChipsInput id="ka-tags" values={draft.tags} onChange={(v) => set('tags', v.map((t) => t.toLowerCase()))} placeholder="e.g. world war ii, japan, 1945" max={30} maxLength={40} />
            </Field>
          </div>
        </Section>

        <Section title="Reference" description="Optional. Add the reference used to verify this information.">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Source Name" error={errors.source} htmlFor="ka-source">
              <Input id="ka-source" value={draft.source} onChange={(e) => set('source', e.target.value)} maxLength={300} placeholder="e.g. Encyclopaedia Britannica" />
            </Field>
            <Field label="Source Link" error={errors.sourceUrl} htmlFor="ka-sourceurl">
              <Input id="ka-sourceurl" type="url" value={draft.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value.trim())} maxLength={2000} placeholder="https://…" aria-invalid={Boolean(errors.sourceUrl)} />
            </Field>
          </div>
        </Section>

        {extras && (
        <MoreOptions startOpen={Boolean(errors.timeline)}>
          <div>
            <Label>Timeline events</Label>
            <p className="mb-3 text-xs text-subtle">Key moments in order. Without any, an article with a start and an end date shows when it began and ended.</p>
            <TimelineEditor entries={draft.timeline} onChange={(v) => set('timeline', v)} />
          </div>
          <SwitchRow label="Featured" description="Highlighted at the top of the public Knowledge page." checked={draft.featured} onChange={(v) => set('featured', v)} disabled={archived} />
        </MoreOptions>
        )}

        <Section title="Publish settings">
          <div className="grid gap-5 lg:grid-cols-2">
            <fieldset disabled={archived} className="min-w-0 disabled:opacity-50">
              <legend className="mb-1.5 text-[13px] font-medium text-foreground-soft">Visibility</legend>
              <div className="grid gap-3 min-[420px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {VISIBILITY_OPTIONS.map(({ value, label, hint, icon: Icon }) => {
                  const selected = visibility === value;
                  return (
                    <label
                      key={value}
                      className={cn(
                        'relative flex items-start gap-3 rounded-xl border p-3.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
                        archived ? 'cursor-not-allowed' : 'cursor-pointer',
                        selected ? 'border-accent! bg-accent/10' : 'border-border bg-surface hover:border-border-strong hover:bg-surface-hover',
                      )}
                    >
                      <input type="radio" name="visibility" value={value} checked={selected} onChange={() => setVisibility(value)} aria-describedby={`ka-visibility-${value}`} className="sr-only" />
                      <Icon aria-hidden className={cn('mt-0.5 h-4 w-4 shrink-0', selected ? 'text-accent-hover' : 'text-subtle')} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-foreground">{label}</span>
                        <span id={`ka-visibility-${value}`} className="mt-0.5 block text-xs text-muted">{hint}</span>
                      </span>
                      <span aria-hidden className={cn('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors', selected ? 'border-accent! bg-accent' : 'border-border-strong bg-surface')}>
                        {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="flex min-w-0 flex-col">
              <p aria-hidden className="mb-1.5 text-[13px] font-medium text-foreground-soft">Availability</p>
              <div className="flex flex-1 items-center justify-between gap-4 rounded-xl border border-border p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{current && !current.isEnabled ? 'Disabled' : 'Enabled'}</p>
                  <p className="mt-0.5 text-xs text-muted">Disabled articles are hidden from users. {current ? 'Change it in the Knowledge Articles list.' : 'You can change it later in the Knowledge Articles list.'}</p>
                </div>
                {!current && <Toggle label="Enabled" checked={draft.isEnabled} onChange={(v) => set('isEnabled', v)} />}
              </div>
            </div>
          </div>
        </Section>
      </div>

      {/* Always in reach. The offset undoes the page's bottom padding (.app-main-pad), which sticky counts from. */}
      <div className="sticky -bottom-6 z-20 -mx-4 mt-5 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-t-2xl sm:border-x">
        <div className="flex gap-2 max-[359px]:flex-wrap sm:justify-end [&>*]:flex-1 sm:[&>*]:flex-none">
          <Link href={listHref} className="inline-flex h-11 items-center justify-center rounded-xl px-3 text-sm font-medium text-foreground-soft hover:bg-surface-hover hover:text-foreground sm:order-none sm:px-5">
            Cancel
          </Link>
          {archived ? (
            <>
              <Button variant="secondary" size="lg" className="px-3 sm:px-5" onClick={() => submit('draft')} isLoading={save.isPending} disabled={busy || !dirty}>
                Save Changes
              </Button>
              <Button size="lg" className="h-11 px-3 text-sm sm:px-5" onClick={() => lifecycle.mutate('restore')} isLoading={lifecycle.isPending} disabled={busy || dirty}>
                <ArchiveRestore aria-hidden className="hidden h-4 w-4 sm:block" /> Restore
              </Button>
            </>
          ) : status === 'published' ? (
            <Button size="lg" className="h-11 px-3 text-sm sm:px-5" onClick={() => submit(visibility)} isLoading={save.isPending} disabled={busy || !dirty}>
              <Save aria-hidden className="hidden h-4 w-4 sm:block" /> Save Changes
            </Button>
          ) : (
            <>
              <Button variant="secondary" size="lg" className="px-3 sm:px-5" onClick={() => submit(current ? visibility : 'draft')} isLoading={current ? save.isPending && save.variables === visibility : saving('draft')} disabled={busy || (Boolean(current) && !dirty)}>
                <Save aria-hidden className="hidden h-4 w-4 sm:block" /> {current ? 'Save Changes' : 'Save Draft'}
              </Button>
              <Button size="lg" className="h-11 px-3 text-sm sm:px-5" onClick={() => submit('published')} isLoading={saving('published')} disabled={busy}>
                <Send aria-hidden className="hidden h-4 w-4 sm:block" /> <span>Publish<span className="max-sm:hidden"> Article</span></span>
              </Button>
            </>
          )}
        </div>
      </div>

      <Modal isOpen={preview} onClose={() => setPreview(false)} size="xl" title="Preview">
        <div className="max-h-[75vh] overflow-y-auto pr-1">
          <ArticleView article={previewOf(draft, category ? { name: category.name, slug: category.slug } : null)} preview />
        </div>
      </Modal>
      <ConfirmDialog
        isOpen={archiving}
        onClose={() => setArchiving(false)}
        onConfirm={() => lifecycle.mutate('archive')}
        title="Archive this knowledge article?"
        description="It will be hidden from visitors and kept under Archived. You can restore it as a draft at any time."
        confirmLabel="Archive"
        isDangerous={false}
        isLoading={lifecycle.isPending}
      />
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-card sm:p-6">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

/** Seldom needed, so closed until asked for (or until one of its fields needs fixing). */
function MoreOptions({ startOpen, children }: { startOpen: boolean; children: ReactNode }) {
  const [chosen, setChosen] = useState(false);
  const open = chosen || startOpen;
  const id = useId();
  return (
    <section className="rounded-2xl border border-border bg-surface shadow-card">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setChosen(!open)} className="flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-left sm:px-6">
        <span>
          <span className="block text-base font-semibold text-foreground">More options</span>
          <span className="block text-sm text-muted">Optional: timeline events, featured</span>
        </span>
        <ChevronDown aria-hidden className={cn('h-5 w-5 shrink-0 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="space-y-6 border-t border-border p-4 sm:p-6">
          {children}
        </div>
      )}
    </section>
  );
}

function Hint({ id, error, children }: { id?: string; error?: string; children?: ReactNode }) {
  if (error) {
    return (
      <p id={id} role="alert" className="mt-1.5 text-xs font-medium text-danger">
        {error}
      </p>
    );
  }
  return children ? <p id={id} className="mt-1.5 text-xs text-subtle">{children}</p> : null;
}

function Field({ label, required, error, hint, className, htmlFor, children }: { label: string; required?: boolean; error?: string; hint?: string; className?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </Label>
      {children}
      <Hint id={htmlFor && `${htmlFor}-hint`} error={error}>{hint}</Hint>
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="mb-5 flex items-start gap-2 rounded-xl border border-warning/30! bg-warning/5 px-4 py-3 text-sm text-foreground">
      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      <p>{children}</p>
    </div>
  );
}

function SwitchRow({ label, description, checked, onChange, disabled }: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 text-xs text-muted">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} disabled={disabled} />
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
