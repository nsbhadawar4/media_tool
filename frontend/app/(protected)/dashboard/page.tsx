'use client';

import Link from 'next/link';
import { AdminOnlyNotice } from '@/components/auth/AdminOnlyNotice';
import { MediaThumbnail } from '@/components/media/MediaThumbnail';
import { useQuery } from '@tanstack/react-query';
import { Suspense, type CSSProperties, type ReactNode } from 'react';
import { Activity, ArrowRight, BookOpenCheck, FileText, FolderClosed, Gamepad2, GraduationCap, HardDrive, Library, Image as ImageIcon, Layers, Trash2, type LucideIcon, Upload } from 'lucide-react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState, InlineErrorState } from '@/components/ui/ErrorState';
import { StatCard, StatCardSkeleton } from '@/components/admin/StatCard';
import { ActivityIcon } from '@/components/admin/ActivityIcon';
import { MediaViewerModals } from '@/components/modals/MediaViewerModals';
import { FolderGrid, FolderGridSkeleton } from '@/components/folders/FolderGrid';
import { FolderCrudModals } from '@/components/folders/FolderCrudModals';
import { FadeUp } from '@/components/ui/motion';
import { KidGamesDashboardCard } from '@/components/kid-games/KidGamesDashboardCard';
import { GamesDashboardCard } from '@/components/games/GamesDashboardCard';
import { LearnClassPicker } from '@/components/courses/LearnClassPicker';
import { LearningOverview } from '@/components/kid-games/progress/LearningOverview';
import { useContentCatalog } from '@/lib/content/useContentCatalog';
import { useMediaViewer } from '@/hooks/useMediaViewer';
import { useFolderCrud } from '@/hooks/useFolderCrud';
import { useUploads } from '@/lib/upload/UploadContext';
import { useAuth } from '@/lib/auth/AuthContext';
import { PageLink } from '@/components/navigation/PageLink';
import { WIDGET_PAGE } from '@/lib/navigation/pageAccess';
import { usePageAccess } from '@/lib/navigation/usePageAccess';
import { dashboardApi } from '@/lib/api/dashboard';
import { foldersApi } from '@/lib/api/folders';
import { formatBytes, formatRelativeTime } from '@/utils/format';
import { iconForFileType, toneForMedia } from '@/utils/fileIcons';
import { cn } from '@/utils/cn';
import { formatPrice, planInfo } from '@/lib/billing/plans';

/** How many folders the overview strip shows before sending people to the full list. */
const RECENT_FOLDER_COUNT = 6;
/** Recent files shown as named tiles; the API returns up to 12, newest first. */
const RECENT_FILE_COUNT = 8;
/** The latest activity only; the rest is on its own page. */
const RECENT_ACTIVITY_COUNT = 5;

interface QuickAction {
  label: string;
  hint: string;
  icon: LucideIcon;
  color: string;
  href: string;
}

/**
 * The signed-in user's home: their own library at a glance. Every figure and list here comes
 * from owner-scoped endpoints (/api/dashboard/*, /api/folders, /api/kid-games), which filter by
 * the session's account on the server — nothing on this page can show another user's data.
 */
export default function DashboardPage() {
  const { user } = useAuth();
  const crud = useFolderCrud(null);
  const { requestUpload } = useUploads();
  // Blocks and shortcuts of a page that is closed to this account (hidden in Admin → Manage Pages, or
  // not for their age) go with it, and nothing is asked of the server for them.
  const { isOpen } = usePageAccess();
  const storageOpen = isOpen('/manage-storage');

  const catalog = useContentCatalog();
  // The enabled blocks, in the administrator's order. A block that is off asks the server for nothing.
  const widgets = catalog.dashboardWidgets.filter((key) => !WIDGET_PAGE[key] || isOpen(WIDGET_PAGE[key]));
  const shows = (...keys: string[]) => keys.some((key) => widgets.includes(key));

  const statsQuery = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: () => dashboardApi.stats(),
    enabled: storageOpen && shows('stats', 'storage'),
  });
  const recentQuery = useQuery({
    queryKey: ['dashboard', 'recent'],
    queryFn: () => dashboardApi.recent(),
    enabled: shows('recent-files', 'recent-activity'),
  });
  // There is no "recent folders" endpoint, and adding one is not what this change is for.
  // The existing list endpoint sorted newest-first answers it for top-level folders, which
  // is what this strip shows; nested folders live one click further in.
  const recentFoldersQuery = useQuery({
    queryKey: ['folders', 'root', '', 'newest'],
    queryFn: () => foldersApi.list({ parentFolder: null, sort: 'newest' }),
    enabled: storageOpen && shows('recent-folders'),
  });

  const stats = statsQuery.data;
  const recentUploads = recentQuery.data?.data.recentUploads ?? [];
  const recentFiles = recentUploads.slice(0, RECENT_FILE_COUNT);
  const recentActivity = (recentQuery.data?.data.recentActivity ?? []).slice(0, RECENT_ACTIVITY_COUNT);
  const recentFolders = (recentFoldersQuery.data?.data.folders ?? []).slice(0, RECENT_FOLDER_COUNT);
  const viewer = useMediaViewer(recentFiles);
  const firstName = user?.name.trim().split(/\s+/)[0];
  // Games and Kid Games come and go with their feature (Admin → Manage Games).
  const showGames = catalog.arcadeGames.length > 0;

  const allQuickActions: QuickAction[] = [
    { label: 'Browse media', hint: 'Photos & videos', icon: ImageIcon, color: '#6BB3E2', href: '/media' },
    { label: 'Browse documents', hint: 'PDF, Word, Excel', icon: FileText, color: '#266569', href: '/documents' },
    { label: 'Courses', hint: 'Classes, subjects & chapters', icon: BookOpenCheck, color: '#266569', href: '/courses' },
    ...(catalog.isSectionOn('games') ? [{ label: 'Play games', hint: 'Ludo, Snake & more', icon: Gamepad2, color: '#F59E0B', href: '/games' }] : []),
    ...(catalog.isSectionOn('kid-games') ? [{ label: 'Kid Games', hint: 'Learn with Classes 1–5', icon: GraduationCap, color: '#F59E0B', href: '/kid-games' }] : []),
    { label: 'Knowledge Hub', hint: 'Articles to explore', icon: Library, color: '#6BB3E2', href: '/knowledge' },
  ];
  const quickActions = allQuickActions.filter((a) => isOpen(a.href));

  /**
   * Every block of the dashboard, by its widget key (Admin → Manage Pages → Dashboard). Only the enabled
   * ones render, in the administrator's order — see catalog.dashboardWidgets, which also leaves
   * Games and Kid Games out while their feature is off.
   */
  const blocks: Record<string, ReactNode> = {
    welcome: (
      <section className="relative overflow-hidden rounded-3xl border border-border bg-surface p-6 sm:p-8">
        <div className="relative">
          <div className="min-w-0">
            <p className="mb-2 flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.18em] text-accent-2"><span aria-hidden className="h-0.5 w-8 shrink-0 rounded-full bg-[#F59E0B]" />{storageOpen ? 'My library' : 'My learning'}</p>
            <h1 className="brand-title text-3xl leading-tight text-foreground sm:text-[40px]">
              {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted sm:text-[15px]">
              {storageOpen
                ? 'Your photos, videos, documents and games — everything you keep, in one private place.'
                : 'Your classes, subjects, courses and games — pick up where you left off.'}
            </p>
          </div>
        </div>
      </section>
    ),
    stats: (
      <>
        {statsQuery.isError ? (
          <ErrorState error={statsQuery.error} onRetry={() => statsQuery.refetch()} subject="your library stats" />
        ) : (
          <div
            className={cn(
              'grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4',
              // Only once the real figures arrive: fading the skeleton in as well would
              // just delay the thing being waited for.
              !statsQuery.isLoading && stats && 'app-content-enter',
            )}
          >
            {statsQuery.isLoading || !stats ? (
              Array.from({ length: 4 }).map((_, index) => <StatCardSkeleton key={index} />)
            ) : (
              <>
                <StatCard
                  index={0}
                  icon={Layers}
                  label="Total files"
                  value={(stats.data.totalImages + stats.data.totalVideos + stats.data.totalDocuments).toLocaleString()}
                  hint="Across your library"
                />
                <StatCard index={1} icon={FolderClosed} label="Folders" value={stats.data.totalFolders.toLocaleString()} hint="Top-level & nested" color="var(--accent-2)" />
                <StatCard index={2} icon={HardDrive} label="Storage used" value={formatBytes(stats.data.storageUsedBytes)} hint="By all your files" color="#266569" />
                <StatCard index={3} icon={Trash2} label="In trash" value={stats.data.trashItems.toLocaleString()} hint={stats.data.trashItems > 0 ? 'Can be restored' : 'Trash is empty'} color="#F59E0B" />
              </>
            )}
          </div>
        )}
      </>
    ),
    'quick-actions': quickActions.length === 0 ? null : (
      <section aria-labelledby="quick-actions-title">
        <h2 id="quick-actions-title" className="brand-title mb-3 text-base font-semibold tracking-tight text-foreground">
          Quick actions
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-6">
          {quickActions.map((action) => (
            <QuickActionTile key={action.label} action={action} />
          ))}
        </div>
      </section>
    ),
    'recent-files': (
      <Card className="min-w-0 xl:col-span-2">
        <CardHeader className="flex items-center justify-between gap-3">
          <h2 className="brand-title text-base font-semibold tracking-tight text-foreground">Recent files</h2>
          <PageLink href="/media" className="inline-flex min-h-10 shrink-0 items-center rounded-lg px-2 text-xs font-medium text-accent transition hover:underline lg:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
            View all
          </PageLink>
        </CardHeader>
        <CardBody>
          {recentQuery.isError ? (
            <InlineErrorState error={recentQuery.error} onRetry={() => recentQuery.refetch()} subject="recent files" />
          ) : recentQuery.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: RECENT_FILE_COUNT }).map((_, index) => (
                <div key={index} className="space-y-2">
                  <div className="aspect-square animate-pulse rounded-xl bg-surface-hover" />
                  <div className="h-3 w-3/4 animate-pulse rounded bg-surface-hover" />
                </div>
              ))}
            </div>
          ) : recentFiles.length === 0 ? (
            <EmptyState
              icon={Upload}
              title="No files yet"
              description="Upload photos, videos or documents and your newest ones will appear here."
            />
          ) : (
            <ul className="app-content-enter grid grid-cols-2 gap-3 sm:grid-cols-4">
              {recentFiles.map((media) => {
                const Icon = iconForFileType(media.fileType, media.mimeType);
                // Same colour the file's card carries in the gallery, so a tile does not
                // change identity between here and there.
                const iconTone = toneForMedia(media.fileType, media.mimeType).icon;
                return (
                  <li key={media.id} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => viewer.openAt(media.id)}
                      aria-label={`Preview ${media.originalName}`}
                      className="group block w-full min-w-0 text-left"
                    >
                      <span className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-hover transition duration-200 group-hover:border-border-strong">
                        {media.fileType === 'image' ? (
                          // The shared thumbnail: a placeholder rather than a broken-image icon if
                          // the picture can't be loaded.
                          <MediaThumbnail media={media} className="transition-transform duration-200 group-hover:scale-[1.06]" />
                        ) : (
                          <Icon className={cn('h-8 w-8', iconTone)} />
                        )}
                        {media.fileType === 'video' && (
                          <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                            Video
                          </span>
                        )}
                      </span>
                      <span className="mt-2 block truncate text-xs font-medium text-foreground" title={media.originalName}>
                        {media.originalName}
                      </span>
                      <span className="block truncate text-[11px] text-muted">
                        {formatBytes(media.size)} · {formatRelativeTime(media.createdAt)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    ),
    'recent-activity': (
      <Card className="flex min-w-0 flex-col">
        <CardHeader className="flex items-center justify-between gap-3">
          <h2 className="brand-title text-base font-semibold tracking-tight text-foreground">Recent activity</h2>
          <PageLink href="/activity" className="inline-flex min-h-10 shrink-0 items-center rounded-lg px-2 text-xs font-medium text-accent transition hover:underline lg:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
            View all
          </PageLink>
        </CardHeader>
        {/* padded={false} rather than a p-0 override — see CardBody for why. */}
        <CardBody padded={false} className="flex-1">
          {recentQuery.isError ? (
            <InlineErrorState error={recentQuery.error} onRetry={() => recentQuery.refetch()} subject="activity" />
          ) : recentQuery.isLoading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: RECENT_ACTIVITY_COUNT }).map((_, index) => (
                <div key={index} className="flex items-start gap-3">
                  <div className="h-7 w-7 shrink-0 animate-pulse rounded-lg bg-surface-hover" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-3 w-3/4 animate-pulse rounded bg-surface-hover" />
                    <div className="h-2.5 w-1/3 animate-pulse rounded bg-surface-hover" />
                  </div>
                </div>
              ))}
            </div>
          ) : recentActivity.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={Activity} title="No activity yet" />
            </div>
          ) : (
            recentActivity.map((log) => (
              <div key={log._id} className="app-content-enter flex items-start gap-3 border-b border-border px-5 py-3 last:border-b-0">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <ActivityIcon action={log.action} className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="wrap-break-word text-xs font-medium text-foreground">{log.message}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{formatRelativeTime(log.createdAt)}</p>
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    ),
    storage: stats ? (
      <StorageOverview
        usedBytes={stats.data.storageUsedBytes}
        images={stats.data.totalImages}
        videos={stats.data.totalVideos}
        documents={stats.data.totalDocuments}
        trashItems={stats.data.trashItems}
      />
    ) : statsQuery.isLoading ? (
      <div aria-hidden className="h-64 animate-pulse rounded-2xl border border-border bg-surface-hover" />
    ) : null,
    // The games an administrator lists for the app (dashboard visibility), featured first.
    games: showGames ? <GamesDashboardCard games={catalog.arcadeGames} featured={catalog.isArcadeFeatured} /> : null,
    'kid-games': <KidGamesDashboardCard />,
    // Courses, games completed and this week in one row — real data only.
    learning: <LearningOverview />,
    // Class first, then only that class's subjects — with this user's progress in each class.
    classes: (
      <section aria-labelledby="learn-by-class-title">
        <div className="mb-3">
          <h2 id="learn-by-class-title" className="brand-title text-base font-semibold tracking-tight text-foreground">My Learning</h2>
          <p className="text-xs text-muted">Choose your class, then a subject to continue.</p>
        </div>
        <LearnClassPicker idPrefix="dashboard" />
      </section>
    ),
    'recent-folders': (
      <section aria-label="Recent folders">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="brand-title text-base font-semibold tracking-tight text-foreground">Recent folders</h2>
          <PageLink href="/folders" className="inline-flex min-h-10 shrink-0 items-center rounded-lg px-2 text-xs font-medium text-accent transition hover:underline lg:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
            View all
          </PageLink>
        </div>

        {recentFoldersQuery.isError ? (
          <InlineErrorState error={recentFoldersQuery.error} onRetry={() => recentFoldersQuery.refetch()} subject="your folders" />
        ) : recentFoldersQuery.isLoading ? (
          <FolderGridSkeleton count={RECENT_FOLDER_COUNT} />
        ) : (
          <FolderGrid
            folders={recentFolders}
            onRename={crud.setFolderToRename}
            onMove={crud.setFolderToMove}
            onDelete={crud.setFolderToDelete}
            onUpload={(folder) => requestUpload(folder._id)}
            emptyMessage="Create your first folder to organize your photos, videos and documents."
          />
        )}
      </section>
    ),
  };

  // Recent activity shares a row with Storage or Recent files when they sit next to each other.
  const isWide = (key: string) => key === 'storage' || key === 'recent-files';
  const rows: string[][] = [];
  for (const key of widgets) {
    if (!(key in blocks) || blocks[key] === null) continue;
    const last = rows[rows.length - 1];
    const pair = last?.length === 1 && ((isWide(last[0]) && key === 'recent-activity') || (last[0] === 'recent-activity' && isWide(key)));
    // The wider block is always on the left.
    if (pair) rows[rows.length - 1] = isWide(key) ? [key, last[0]] : [last[0], key];
    else rows.push([key]);
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 sm:gap-8">
      {/* Shown only after a visit to /admin by a signed-in non-admin (see the admin layout). */}
      <Suspense fallback={null}>
        <AdminOnlyNotice />
      </Suspense>
      {/* The page keeps its heading when the Welcome block (which holds it) is switched off. */}
      {!widgets.includes('welcome') && <h1 className="sr-only">Dashboard</h1>}

      {/* A paid plan chosen at onboarding stays pending until real payment exists — say so plainly. */}
      {user?.plan && user.subscriptionStatus === 'pending' && (
        <div role="status" className="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3.5 text-sm">
          <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden />
          <p className="text-foreground-soft">
            <span className="font-semibold text-foreground">Your {planInfo(user.plan).name} plan ({formatPrice(planInfo(user.plan).price)}/month) is waiting for payment.</span>{' '}
            Online payments aren’t available yet, so nothing has been charged — you have full access to the Free plan until then.
          </p>
        </div>
      )}

      {rows.map((row, index) =>
        row.length === 2 ? (
          <FadeUp key={row.join('+')} index={index} className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-3">
            {row.map((key) => (isWide(key) ? <div key={key} className="min-w-0 xl:col-span-2 xl:[&>*]:h-full">{blocks[key]}</div> : <div key={key} className="min-w-0 xl:[&>*]:h-full">{blocks[key]}</div>))}
          </FadeUp>
        ) : (
          <FadeUp key={row[0]} index={index}>
            {blocks[row[0]]}
          </FadeUp>
        ),
      )}

      {widgets.length === 0 && <EmptyState icon={Layers} title="Nothing to show here yet" description={storageOpen ? 'Your dashboard has no blocks switched on. Your files are still in Media, Documents and Folders.' : 'Your dashboard has no blocks switched on. Your courses and games are still in the menu.'} />}

      <MediaViewerModals viewer={viewer} />
      <FolderCrudModals crud={crud} />
    </div>
  );
}

/** One quick action: a coloured tile that links to a page. */
function QuickActionTile({ action }: { action: QuickAction }) {
  const Icon = action.icon;
  const style = { '--tile': action.color } as CSSProperties;
  const className =
    'card-interactive group relative flex min-w-0 flex-col items-start gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-4 text-left';
  const content = (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
        style={{ backgroundColor: `color-mix(in srgb, ${action.color} 35%, transparent)` }}
      />
      <span
        className="icon-tile flex h-10 w-10 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-105"
        style={{
          color: action.color,
          backgroundColor: `color-mix(in srgb, ${action.color} 14%, transparent)`,
          borderColor: `color-mix(in srgb, ${action.color} 28%, transparent)`,
        }}
      >
        <Icon className="h-5 w-5" strokeWidth={1.9} />
      </span>
      <span className="block w-full min-w-0">
        <span className="flex items-center gap-1 text-sm font-semibold text-foreground">
          <span className="truncate">{action.label}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100" />
        </span>
        <span className="block truncate text-xs text-muted">{action.hint}</span>
      </span>
    </>
  );

  return (
    <Link href={action.href} style={style} className={className}>
      {content}
    </Link>
  );
}

/**
 * Used storage plus how the library is made up. There is no quota to measure against, so the
 * bar shows the share of files by kind rather than a fill level that would imply a limit.
 */
function StorageOverview({
  usedBytes,
  images,
  videos,
  documents,
  trashItems,
}: {
  usedBytes: number;
  images: number;
  videos: number;
  documents: number;
  trashItems: number;
}) {
  const total = images + videos + documents;
  const parts = [
    { label: 'Images', count: images, color: 'bg-[#6BB3E2]' },
    { label: 'Videos', count: videos, color: 'bg-[#F59E0B]' },
    { label: 'Documents', count: documents, color: 'bg-[#266569]' },
  ];

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <HardDrive className="h-4 w-4" />
          </span>
          <h2 className="brand-title text-base font-semibold tracking-tight text-foreground">Storage by file type</h2>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {/* Trash's way in now that it has left the sidebar. */}
          <PageLink
            href="/trash"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted transition hover:bg-surface-hover hover:text-foreground lg:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Trash{trashItems > 0 ? ` (${trashItems})` : ''}
          </PageLink>
          <PageLink
            href="/manage-storage"
            className="inline-flex min-h-10 items-center rounded-lg px-2 py-1 text-xs font-medium text-accent transition hover:bg-accent/10 lg:min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            Manage
          </PageLink>
        </div>
      </CardHeader>
      <CardBody>
        <p className="text-3xl font-semibold tabular-nums tracking-tight text-foreground">{formatBytes(usedBytes)}</p>
        <p className="text-xs text-muted">used across {total} {total === 1 ? 'file' : 'files'}</p>

        <div
          className="mt-5 flex h-2 w-full overflow-hidden rounded-full bg-surface-hover"
          role="img"
          aria-label={`Library composition: ${images} images, ${videos} videos, ${documents} documents`}
        >
          {total > 0 &&
            parts.map((part) => (
              <div
                key={part.label}
                className={cn('h-full transition-all duration-500', part.color)}
                style={{ width: `${(part.count / total) * 100}%` }}
              />
            ))}
        </div>

        <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {parts.map((part) => (
            <li key={part.label} className="flex items-center gap-2.5 rounded-xl bg-surface-hover/60 px-3 py-2.5">
              <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', part.color)} aria-hidden />
              <span className="flex-1 text-xs text-muted">{part.label}</span>
              <span className="text-sm font-semibold tabular-nums text-foreground">{part.count}</span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
