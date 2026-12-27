import type { Metadata } from 'next';
import { getPageAccess } from '@/lib/server/pageAccess';
import { isPathOpen } from '@/lib/navigation/pageAccess';
import { ContentUnavailableError } from '@/lib/server/contentErrors';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowRight, BookOpen, Gamepad2 } from 'lucide-react';
import { currentViewer } from '@/components/marketing/MarketingShell';
import { builtInSubtitle, classPicture, classVars } from '@/components/kid-games/cards/ClassCourseCard';
import { getPublicCurriculum, getPublicSchedule, getServerCatalog } from '@/lib/server/contentCatalog';
import { SubjectCards } from '@/components/courses/SubjectCards';
import { SchedulePicker } from '@/components/courses/SchedulePicker';
import { hasCalendar, parseSchedule, resolveSchedule, scheduleApiSearch, scheduleLabel } from '@/lib/content/academicCalendar';
import { ScheduleEmptyState } from '@/components/courses/ClassStates';
import { ClassProgressBar } from '@/components/courses/LearnWidgets';
import { ThemedPlaceholder } from '@/components/courses/ThemedPlaceholder';
import { resolveCatalog } from '@/lib/content/catalog';
import { siteMetadataBase } from '@/lib/site';
import { LOGIN_PATH } from '@/lib/auth/routes';
import { classGamesPath, classPath, subjectHasChapters, subjectPath } from '@/lib/content/learnPaths';
import { CourseBreadcrumb } from '@/components/courses/CourseBreadcrumb';

/**
 * /classes/class-N — a class as visitors see it before signing in: its picture, what it covers and
 * the subjects in it, read from the same catalog administrators manage in Manage Courses (so a
 * renamed, re-pictured or newly added class shows here at once). Each subject opens its own page
 * (/classes/class-N/<subject>) with its chapters; while Kid Games is on, starting to learn goes on
 * to the class's games, through sign-in when needed. Signed-in users read the same pages.
 *
 * Only published, visible classes open here: a hidden or draft class is "not found" for everyone,
 * and administrators preview it in Manage Courses (/admin/courses/N/preview).
 */
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ slug: string }>; searchParams: Promise<{ year?: string | string[]; month?: string | string[] }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  // Listed classes only: a hidden class's title isn't given away on its "not found" page.
  const view = resolveCatalog(await getServerCatalog()).classViews.find((c) => c.key === slug);
  return {
    title: view ? `${view.title} — media_tool` : 'Class — media_tool',
    description: view?.description || 'Structured learning with games in every subject.',
    alternates: { canonical: `/classes/${slug}` },
    metadataBase: await siteMetadataBase(),
  };
}

export default async function PublicClassPage({ params, searchParams }: Params) {
  const { slug } = await params;
  const asked = parseSchedule(await searchParams);
  const [raw, calendar] = await Promise.all([getServerCatalog(), getPublicSchedule(slug)]);
  if (!raw) throw new ContentUnavailableError('class');
  // The class may have a calendar (chapters an administrator scheduled): the year and month in the address, or the
  // current ones, decide which subjects and chapters are read from the database. Without one — or if the calendar
  // cannot be read — everything shows as it always has.
  const schedule = calendar.status === 'ok' && hasCalendar(calendar.data) ? calendar.data : null;
  const { selected } = schedule ? resolveSchedule(schedule, asked) : { selected: null };
  // A year without a month (the year selector) opens on one: make that month the address, so a refresh or a shared
  // link shows the same month tomorrow as today.
  if (schedule && selected && asked && asked !== 'invalid' && asked.month === null && selected.month !== null) redirect(classPath(slug, selected));
  const curriculum = await getPublicCurriculum(slug, scheduleApiSearch(selected));
  if (curriculum.status === 'error') throw new ContentUnavailableError('class');
  const catalog = resolveCatalog(raw);
  // Published, visible classes only (drafts and hidden classes are previewed in Manage Courses).
  // The Kid Games switch doesn't matter here; it only decides whether the class's games can be played.
  const view = catalog.classViews.find((c) => c.key === slug);
  if (!view || curriculum.status === 'missing') notFound();
  const kidGamesOpen = catalog.isSectionOn('kid-games') && isPathOpen(await getPageAccess(), '/kid-games');

  const viewer = await currentViewer();
  const signedIn = viewer !== 'visitor';
  // Games are counted only while Kid Games, where they are played, is open.
  const subjects = curriculum.data.subjects.map((s) => ({ ...s, games: kidGamesOpen ? s.games : 0 }));
  // The headline figures are for the whole class, whichever month is shown (the calendar read carries them).
  const totals = schedule?.totals ?? { subjects: subjects.length, chapters: subjects.reduce((n, s) => n + s.chapters.length, 0), games: subjects.reduce((n, s) => n + s.games, 0) };
  const games = kidGamesOpen ? totals.games : 0;
  const chapters = totals.chapters;
  // Where to look instead when the chosen place is empty: the first month that has something.
  const firstOpen = (() => {
    const y = schedule?.years.find((x) => x.academicYear === schedule.currentYear) ?? schedule?.years[0];
    const m = y?.months.find((x) => x.month !== null);
    if (y && m) return { schedule: { year: y.academicYear, month: m.month }, label: scheduleLabel({ year: y.academicYear, month: m.month }) };
    return null;
  })();
  // Studying needs no account and no Kid Games: start at the first subject with chapters (or, in an empty month,
  // at the first month that has some, or the subjects list). The class's games are a second way in.
  const firstSubject = subjects.find(subjectHasChapters) ?? subjects[0];
  const start = firstSubject
    ? { href: subjectPath(view.key, firstSubject.key, selected), label: 'Start learning' }
    : firstOpen
      ? { href: classPath(view.key, firstOpen.schedule), label: 'Start learning' }
      : { href: '#class-subjects', label: 'See subjects' };
  const gamesHref = signedIn ? classGamesPath(view.key) : `${LOGIN_PATH}?from=${classGamesPath(view.key)}`;
  const picture = classPicture(view.level, view.thumbnailUrl, view.title, view.isCode);
  const subtitle = view.subtitle || (view.isCode ? builtInSubtitle(view.level) : undefined);

  return (
      <div style={classVars(view.level)} className="relative px-4 pb-20 pt-4 sm:px-6 sm:pt-5 lg:px-8">
        <div aria-hidden className="mk-hero-glow mk-hero-fade pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-6xl">
          <div className="mb-6">
            <CourseBreadcrumb items={[{ label: 'Courses', href: '/classes' }, { label: view.title }]} />
          </div>

          <section className="anim-rise grid items-center gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-12">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] border border-border shadow-card">
              {picture ? (
                picture.local ? (
                  <Image src={picture.src} alt={picture.alt} fill priority sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" style={picture.focus ? { objectPosition: picture.focus } : undefined} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- an uploaded or linked picture, loaded as it is
                  <img src={picture.src} alt={picture.alt} className="absolute inset-0 h-full w-full object-cover" referrerPolicy="no-referrer" />
                )
              ) : (
                <ThemedPlaceholder level={view.level} marks={subjects.map((s) => s.glyph || s.title.slice(0, 1)).slice(0, 4)} />
              )}
              <span aria-hidden className="kg-photo-veil pointer-events-none absolute inset-0" />
              <span className="absolute left-5 top-5 rounded-full border border-white/30 bg-slate-900/45 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-white backdrop-blur-md">
                Class {view.level}
              </span>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[color-mix(in_srgb,var(--kg)_70%,var(--foreground))]">{subtitle ?? `Class ${view.level}`}</p>
              <h1 className="brand-title mt-2 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">{view.title}</h1>
              {view.description && <p className="mt-4 text-lg leading-relaxed text-foreground-soft">{view.description}</p>}
              {view.details && <p className="mt-3 whitespace-pre-line text-base leading-relaxed text-muted">{view.details}</p>}
              <ul className="mt-6 flex flex-wrap gap-2 text-sm" aria-label="About this class">
                <li className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1.5 text-foreground-soft">
                  <BookOpen aria-hidden className="h-4 w-4 text-accent" />
                  {totals.subjects} {totals.subjects === 1 ? 'subject' : 'subjects'}
                </li>
                {chapters > 0 && (
                  <li className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1.5 text-foreground-soft">
                    <BookOpen aria-hidden className="h-4 w-4 text-accent" />
                    {chapters} {chapters === 1 ? 'chapter' : 'chapters'}
                  </li>
                )}
                {games > 0 && (
                  <li className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1.5 text-foreground-soft">
                    <Gamepad2 aria-hidden className="h-4 w-4 text-accent" />
                    {games} learning {games === 1 ? 'game' : 'games'}
                  </li>
                )}
              </ul>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href={start.href} className="mk-btn-primary btn-primary inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold text-accent-foreground">
                  {start.label}
                  <ArrowRight aria-hidden className="h-4 w-4" />
                </Link>
                {kidGamesOpen && games > 0 && (
                  <Link href={gamesHref} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-6 text-sm font-semibold text-foreground transition-colors hover:bg-surface-hover">
                    <Gamepad2 aria-hidden className="h-4 w-4" />
                    {signedIn ? 'Play learning games' : 'Sign in to play games'}
                  </Link>
                )}
              </div>
              <ClassProgressBar classSlug={view.key} signedIn={signedIn} />
            </div>
          </section>

          {schedule && selected && hasCalendar(schedule) && (
            <section aria-labelledby="class-calendar" className="mt-16">
              <p className="mb-2 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[color-mix(in_srgb,var(--kg)_70%,var(--foreground))]">
                <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-(--kg) text-[11px] text-white">2</span>
                Step 2 · Choose the year and month
              </p>
              <h2 id="class-calendar" className="mb-6 text-2xl font-semibold tracking-tight text-foreground">
                When do you want to learn?
              </h2>
              <SchedulePicker classKey={view.key} schedule={schedule} selected={selected} />
            </section>
          )}

          <section aria-labelledby="class-subjects" className="mt-12 scroll-mt-24" id="class-subjects-section">
            <p className="mb-2 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[color-mix(in_srgb,var(--kg)_70%,var(--foreground))]">
              <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-(--kg) text-[11px] text-white">{schedule && selected && hasCalendar(schedule) ? 3 : 2}</span>
              Step {schedule && selected && hasCalendar(schedule) ? 3 : 2} · Choose a subject
            </p>
            <h2 id="class-subjects" className="text-2xl font-semibold tracking-tight text-foreground">
              {selected ? `Your subjects · ${scheduleLabel(selected)}` : `Subjects in ${view.title}`}
            </h2>
            <div className="mt-6">
              {selected && subjects.length === 0 ? (
                <ScheduleEmptyState
                  place={scheduleLabel(selected)}
                  offer={firstOpen ? { href: classPath(view.key, firstOpen.schedule), label: `See ${firstOpen.label}` } : undefined}
                />
              ) : (
                <SubjectCards classKey={view.key} subjects={subjects} kidGamesOn={kidGamesOpen} signedIn={signedIn} schedule={selected} />
              )}
            </div>
          </section>
        </div>
      </div>
  );
}
