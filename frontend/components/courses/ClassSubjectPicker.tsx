'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpen, Calculator, Check, FlaskConical, FolderSearch, GraduationCap, RefreshCw } from 'lucide-react';
import type { CSSProperties } from 'react';
import { contentApi } from '@/lib/api/content';
import { ApiError } from '@/lib/api/client';
import type { ClassView } from '@/lib/content/catalog';
import { classPath } from '@/lib/content/learnPaths';
import { classPicture, classVars } from '@/components/kid-games/cards/ClassCourseCard';
import { SubjectCards } from './SubjectCards';
import { SubjectCardsSkeleton } from './ClassStates';
import { cn } from '@/utils/cn';

/** The address keeps the chosen class (?class=class-7), so a refresh, a new tab or Back keeps it. */
export const CLASS_PARAM = 'class';

export type PickerClass = ClassView & { subjects?: number };

/**
 * Class first, then subject: the classes as they are published (none hard-coded — a class an
 * administrator adds appears here by itself), and, once one is chosen, only the subjects that class
 * offers, read from the server for that class alone (the same rules as its page: visible subjects
 * of a published, visible class). Each subject opens /classes/<class>/<subject>, where the server
 * checks the pair again. Changing class clears the subjects at once and loads the new class's —
 * they are a separate query per class, so another class's subjects never show, even for a moment.
 *
 * `landing`: the home page's look (on its emerald panel) — the chosen class glows in the accent with
 * its photo shown plainly, and a failed load gets an illustration and a pill button. The app keeps the
 * class-coloured look.
 */
export function ClassSubjectPicker({ classes, kidGamesOn, progress, idPrefix = 'pick', landing = false }: { classes: readonly PickerClass[]; kidGamesOn: boolean; progress?: ReadonlyMap<string, number>; idPrefix?: string; landing?: boolean }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const requested = params.get(CLASS_PARAM);
  const selected = classes.find((c) => c.key === requested) ?? null;

  const subjects = useQuery({
    queryKey: ['content', 'class-curriculum', selected?.key],
    queryFn: async ({ signal }) => (await contentApi.classCurriculum(selected!.key, signal)).data,
    enabled: Boolean(selected),
    staleTime: 30_000,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });

  // The native History API (synced with useSearchParams by Next): the choice shows at once, with no
  // server round trip, and still lives in the address for a refresh, a new tab or Back.
  const choose = (key: string) => {
    const next = new URLSearchParams(params.toString());
    next.set(CLASS_PARAM, key);
    window.history.replaceState(null, '', `${pathname}?${next.toString()}${window.location.hash}`);
  };

  if (classes.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-border px-6 py-10 text-center">
        <GraduationCap aria-hidden className="h-8 w-8 text-muted" />
        <p className="font-semibold text-foreground">No classes available yet.</p>
      </div>
    );
  }

  const panelId = `${idPrefix}-subjects`;
  // The prompt's button goes away once it is used, so focus moves to the subjects that replace it.
  const chooseFromPrompt = (key: string) => {
    choose(key);
    document.getElementById(panelId)?.focus({ preventScroll: true });
  };
  return (
    <div className="space-y-6">
      <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-accent-2">
        <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-[11px] text-accent-foreground">1</span>
        Step 1 · Choose your class
      </p>
      <div role="radiogroup" aria-label="Choose your class" className={cn('grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:grid-cols-3', landing ? 'lg:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]' : 'lg:grid-cols-4 xl:grid-cols-5')}>
        {classes.map((c, i) => {
          const on = c.key === selected?.key;
          const picture = classPicture(c.level, c.thumbnailUrl, c.title, c.isCode);
          const percent = progress?.get(c.key);
          return (
            <button
              key={c.key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-controls={panelId}
              onClick={() => choose(c.key)}
              style={{ ...classVars(c.level), '--i': i } as CSSProperties}
              className={cn(
                'anim-rise group relative flex min-h-[4.5rem] min-w-0 items-center gap-3 rounded-2xl border p-2.5 pr-3 text-left transition duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2',
                landing ? 'focus-visible:outline-accent-2' : 'bg-surface shadow-card hover:border-(--kg) hover:shadow-lift focus-visible:outline-(--kg)',
                landing
                  ? on
                    ? 'border-2 border-accent-2 bg-surface-elevated shadow-[0_0_0_3px_var(--glow),0_0_28px_-6px_var(--accent-2)]'
                    : 'border-border bg-surface-elevated/70 hover:border-accent-2'
                  : on
                    ? 'border-(--kg) ring-2 ring-(--kg)/40'
                    : 'border-border',
              )}
            >
              <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-linear-to-br from-(--kg) to-(--kg-2) text-lg font-bold text-white">
                {picture &&
                  (picture.local ? (
                    <Image src={picture.src} alt="" fill sizes="56px" className={cn('object-cover', landing ? 'opacity-100' : 'opacity-70')} style={picture.focus ? { objectPosition: picture.focus } : undefined} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- an uploaded or linked picture
                    <img src={picture.src} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" loading="lazy" referrerPolicy="no-referrer" />
                  ))}
                {!(landing && picture) && <span className="relative [text-shadow:0_1px_3px_rgba(0,0,0,0.6)]">{c.level}</span>}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate font-semibold text-foreground', landing ? 'text-base' : 'text-sm')}>{c.title}</span>
                <span className="block truncate text-xs text-muted">
                  {c.subtitle || (typeof c.subjects === 'number' ? `${c.subjects} ${c.subjects === 1 ? 'subject' : 'subjects'}` : 'Open subjects')}
                </span>
                {typeof percent === 'number' && percent > 0 && (
                  <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface-hover" aria-label={`${percent}% complete`}>
                    <span className="block h-full rounded-full bg-(--kg)" style={{ width: `${percent}%` }} />
                  </span>
                )}
              </span>
              {on && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute flex h-5 w-5 items-center justify-center rounded-full shadow-card',
                    landing ? 'right-2.5 top-2.5 bg-accent-2 text-accent-foreground' : '-right-1.5 -top-1.5 bg-(--kg) text-white',
                  )}
                >
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <section id={panelId} tabIndex={-1} aria-live="polite" aria-label={selected ? `${selected.title} subjects` : 'Subjects'} style={selected ? classVars(selected.level) : undefined} className="scroll-mt-24 rounded-3xl">
        {!selected ? (
          <SubjectsPrompt only={classes.length === 1 ? classes[0] : undefined} onChoose={chooseFromPrompt} />
        ) : (
          <div key={selected.key} className={cn('space-y-5 rounded-3xl border p-4 shadow-card sm:p-6', landing ? 'border-border-strong bg-surface/40' : 'border-border bg-surface/60')}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className={cn('inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em]', landing ? 'text-accent-2' : 'text-[color-mix(in_srgb,var(--kg)_70%,var(--foreground))]')}>
                  <span aria-hidden className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[11px]', landing ? 'bg-accent-2 text-accent-foreground' : 'bg-(--kg) text-white')}>2</span>
                  Step 2 · {selected.title}
                </p>
                <h3 className="mt-1 text-lg font-semibold tracking-tight text-foreground sm:text-xl">Choose a subject to continue</h3>
              </div>
              <Link href={classPath(selected.key)} className={cn('group inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold', landing ? 'text-accent-2' : 'text-[color-mix(in_srgb,var(--kg)_70%,var(--foreground))]')}>
                Open {selected.title}
                <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
            {subjects.isPending ? (
              <div aria-busy="true" aria-label="Loading subjects">
                <SubjectCardsSkeleton />
              </div>
            ) : subjects.isError ? (
              <div className={cn('flex flex-col items-center rounded-2xl border px-5 py-8 text-center', landing ? 'border-border-strong bg-surface/40' : 'border-border bg-surface')}>
                {landing && <FolderSearch aria-hidden className="mb-3 h-12 w-12 text-accent-2" strokeWidth={1.5} />}
                <p className="font-semibold text-foreground">{subjects.error instanceof ApiError && subjects.error.status === 404 ? `${selected.title} is not available right now` : 'Unable to load the subjects'}</p>
                {!(subjects.error instanceof ApiError && subjects.error.status === 404) && (
                  <button type="button" onClick={() => void subjects.refetch()} className={cn('btn-primary mt-4 inline-flex h-10 items-center gap-2 px-4 text-sm font-semibold text-accent-foreground', landing ? 'rounded-full px-6' : 'rounded-xl')}>
                    <RefreshCw aria-hidden className="h-4 w-4" />
                    Try Again
                  </button>
                )}
              </div>
            ) : (
              <SubjectCards classKey={selected.key} subjects={subjects.data.subjects} kidGamesOn={kidGamesOn} />
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** The cards in the prompt: back left, back right, then the front one. Upright, so their icons stay crisp. Decoration only. */
const PREVIEW_CARDS = [
  { icon: Calculator, tone: 'bg-(--mk-amber)', place: 'left-0 top-6 group-hover/prompt:-translate-x-1.5' },
  { icon: FlaskConical, tone: 'bg-(--mk-blue-dark)', place: 'right-0 top-6 items-end group-hover/prompt:translate-x-1.5' },
  { icon: BookOpen, tone: 'bg-(--mk-teal)', place: 'left-1/2 top-2 -translate-x-1/2 group-hover/prompt:-translate-y-1' },
] as const;

/**
 * Step 2 before a class is chosen. Built from fills, not outlines: the home page's theme hides
 * borders and shadows. With a single class on offer (`only`), a button chooses it from here.
 */
function SubjectsPrompt({ only, onChoose }: { only?: PickerClass; onChoose: (key: string) => void }) {
  return (
    <div className="group/prompt relative grid items-center gap-8 overflow-hidden rounded-3xl bg-linear-to-br from-[color-mix(in_srgb,var(--accent)_20%,var(--surface))] to-[color-mix(in_srgb,var(--accent)_7%,var(--surface))] px-6 py-8 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-10 sm:py-10 lg:px-12">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-accent-2">
          <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-surface text-[11px]">2</span>
          Step 2 · Choose a subject
        </p>
        <h3 className="mt-4 text-balance text-xl font-bold leading-tight tracking-tight text-foreground sm:text-2xl">Your subjects will appear here</h3>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-foreground-soft">
          {only ? `Choose ${only.title} to see its subjects, each with its own chapters, lessons and questions.` : 'Choose your class above to see its subjects, each with its own chapters, lessons and questions.'}
        </p>
        {only && (
          <button type="button" onClick={() => onChoose(only.key)} className="btn-primary group/cta mt-6 inline-flex min-h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold text-accent-foreground">
            Start with {only.title}
            <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover/cta:translate-x-0.5" />
          </button>
        )}
      </div>
      <div aria-hidden className="pointer-events-none relative mx-auto h-44 w-64 sm:mx-0 lg:w-72">
        {PREVIEW_CARDS.map(({ icon: Icon, tone, place }, i) => (
          <div key={tone} className={cn('absolute flex flex-col rounded-2xl p-3.5 transition duration-300 ease-out', i === 2 ? 'h-40 w-32 bg-surface' : 'h-36 w-28 bg-[color-mix(in_srgb,var(--surface)_70%,var(--accent))]', place)}>
            <span className={cn('flex h-11 w-11 items-center justify-center rounded-xl text-white', tone)}>
              <Icon className="h-5 w-5" />
            </span>
            <span className="mt-auto h-2 w-4/5 rounded-full bg-foreground/20" />
            <span className="mt-2 h-2 w-1/2 rounded-full bg-foreground/10" />
          </div>
        ))}
      </div>
    </div>
  );
}
