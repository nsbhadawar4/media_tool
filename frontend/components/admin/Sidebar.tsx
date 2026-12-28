'use client';

import Link from 'next/link';
import { accountLabel } from '@/lib/auth/account';
import { useEffect, useLayoutEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ChevronsLeft, FolderClosed, HardDrive, LogOut, Users } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { Avatar } from '@/components/ui/Avatar';
import { useAuth } from '@/lib/auth/AuthContext';
import { useLogoutPrompt } from '@/components/auth/LogoutPrompt';
import { dashboardApi } from '@/lib/api/dashboard';
import { adminApi } from '@/lib/api/admin';
import { formatBytes } from '@/utils/format';
import { ADMIN_HOME_PATH, ADMIN_LIBRARY_PATH, USER_HOME_PATH } from '@/lib/auth/routes';
import { ADMIN_NAV_GROUPS, USER_NAV_GROUPS, isNavItemActive, isNavParentActive, openNavGroups, type NavItem } from './navItems';
import { useContentCatalog } from '@/lib/content/useContentCatalog';
import { usePageAccess } from '@/lib/navigation/usePageAccess';
import { BADGE_MEANING, badgeText, useNavBadges } from './navBadges';
import { cn } from '@/utils/cn';

interface SidebarContentProps {
  variant?: 'user' | 'admin';
  /** Icon-only rail. Labels fade and collapse; each link gains a tooltip. */
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  /** Called after any navigation, so the mobile drawer can close itself. */
  onNavigate?: () => void;
}

/**
 * The navigation itself, shared by the desktop rail and the mobile drawer so the two can
 * never drift apart.
 */
export function SidebarContent({
  variant = 'user',
  collapsed = false,
  onNavigate,
}: SidebarContentProps) {
  const pathname = usePathname();
  const { isAdmin, user } = useAuth();
  const pages = usePageAccess();
  // Same key the dashboard uses, so this is a cache hit rather than a second request.
  const statsQuery = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: () => dashboardApi.stats(),
    enabled: variant === 'user' && pages.settled && pages.isOpen('/manage-storage'),
  });
  // The admin panel's equivalent: the whole installation, shared with the admin dashboard's cards.
  const adminStatsQuery = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: ({ signal }) => adminApi.stats(signal),
    enabled: variant === 'admin',
  });
  const storageUsed =
    (variant === 'admin' ? adminStatsQuery.data?.data.storageUsedBytes : statsQuery.data?.data.storageUsedBytes) ?? null;

  // A parent's own open/closed choice lasts for the page it was made on; on any navigation the active
  // page decides again, so opening Media or Documents (even by URL) expands Storage Management.
  const [toggled, setToggled] = useState<{ path: string; open: Record<string, boolean> }>({ path: pathname, open: {} });

  const { requestLogout } = useLogoutPrompt();
  const handleLogout = () => {
    onNavigate?.();
    requestLogout();
  };

  const isAdminArea = variant === 'admin';
  const badges = useNavBadges();
  // Only an administrator is offered the cross-link, and only from the other side.
  const crossLink: NavItem | null = isAdminArea
    ? { href: ADMIN_LIBRARY_PATH, label: 'My library', icon: FolderClosed }
    : isAdmin
      ? { href: ADMIN_HOME_PATH, label: 'Administration', icon: Users }
      : null;

  // Planned entries are rendered too, as disabled "Soon" rows (the user nav has none).
  const catalog = useContentCatalog();
  const groups = [
    ...(isAdminArea ? ADMIN_NAV_GROUPS : openNavGroups(USER_NAV_GROUPS, catalog.isSectionOn, pages.isOpen)),
    // The cross-link is the menu's last section, styled like every other entry.
    ...(crossLink ? [{ label: isAdminArea ? 'Your files' : 'Admin', items: [crossLink] }] : []),
  ];

  /*
   * One layout, open or closed. Closing the rail only narrows it: every icon keeps its place (each
   * row's icon sits 38px from the left edge, the middle of the 76px rail), and the words fade out
   * and are clipped by the narrowing width. Nothing is swapped, added or taken away on the way, so
   * there is nothing to flash — the rail simply slides.
   */
  /** Words beside an icon: fade with the rail (quickly out, a moment later back in). */
  const fade = cn('rail-fade whitespace-nowrap', collapsed && 'rail-faded');

  const linkClass = 'nav-link group relative flex items-center gap-3 rounded-xl py-2.5 pl-[17px] pr-3 text-[13px] font-medium transition-colors duration-150';

  /** One row: a link, a disabled "Soon" row, or (nested) a child of an expandable parent. */
  const renderItem = (item: NavItem, nested = false) => {
      const Icon = item.icon;
      if (item.planned) {
        // Not a link: the page does not exist yet, and a dead link is worse than a
        // clearly unavailable row.
        return (
          <div
            key={item.href}
            aria-disabled="true"
            aria-label={`${item.label} (coming soon)`}
            data-tooltip={collapsed ? `${item.label} · Soon` : undefined}
            data-tooltip-side="right"
            className={cn(linkClass, 'cursor-default select-none text-sidebar-foreground/45')}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} />
            <span className={cn(fade, 'truncate')}>{item.label}</span>
            <span className={cn(fade, 'ml-auto rounded-md border border-border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-sidebar-foreground/55')}>
              Soon
            </span>
          </div>
        );
      }
      const isActive = isNavItemActive(pathname, item.href, item.exact, item.except);
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          aria-current={isActive ? 'page' : undefined}
          aria-label={collapsed ? item.label : undefined}
          data-tooltip={collapsed ? item.label : undefined}
          data-tooltip-side="right"
          className={cn(
            linkClass,
            isActive
              ? 'nav-active-pill text-sidebar-active'
              : 'hover:bg-sidebar-hover hover:text-sidebar-active',
          )}
        >
          {/* Marks the active item without relying on colour alone. */}
          <span
            aria-hidden
            className={cn(
              'absolute top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-full bg-accent nav-indicator transition-all duration-300',
              nested && !collapsed ? '-left-[9px]' : '-left-3',
              isActive ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0',
            )}
          />
          <Icon
            className={cn(
              'nav-icon h-[18px] w-[18px] shrink-0',
              isActive ? 'text-accent-2' : 'text-sidebar-foreground/80 group-hover:text-sidebar-active',
            )}
            strokeWidth={1.85}
          />
          <span className={cn(fade, 'truncate')}>{item.label}</span>
          {badges[item.href] ? (
            <span
              aria-label={`${badges[item.href]} ${BADGE_MEANING[item.href] ?? 'waiting'}`}
              className={cn(
                'flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-accent font-bold leading-none tabular-nums text-accent-foreground',
                badges[item.href] > 99 ? 'text-[9px]' : 'text-[11px]',
                collapsed ? 'absolute left-[34px] top-0' : 'ml-auto',
              )}
            >
              {badgeText(badges[item.href])}
            </span>
          ) : null}
        </Link>
      );
  };

  /**
   * An expandable parent (Storage Management): a link to its overview, a chevron, its pages nested
   * below. In the closed rail its pages stay listed (their indent slides away, so each icon lines up
   * with the rest) and the chevron fades — the same rows, only narrower.
   */
  const renderParent = (item: NavItem) => {
    const Icon = item.icon;
    const kids = item.children ?? [];
    const active = isNavParentActive(pathname, item);
    const overrides = toggled.path === pathname ? toggled.open : {};
    const open = collapsed || (overrides[item.label] ?? active);
    const panelId = `nav-sub-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return (
      <div key={item.label}>
        <div className={cn('relative rounded-xl transition-colors duration-150', active ? 'text-sidebar-active' : 'text-sidebar-foreground hover:bg-sidebar-hover hover:text-sidebar-active')}>
          {/* The label opens the overview and opens the group; the chevron only toggles it. */}
          <Link
            href={item.href}
            onClick={() => {
              setToggled({ path: item.href, open: { ...overrides, [item.label]: true } });
              onNavigate?.();
            }}
            aria-label={collapsed ? item.label : undefined}
            data-tooltip={collapsed ? item.label : undefined}
            data-tooltip-side="right"
            className={cn(linkClass, 'w-full pr-11')}
          >
            <Icon className={cn('nav-icon h-[18px] w-[18px] shrink-0', active ? 'text-accent-2' : 'text-sidebar-foreground/80 group-hover:text-sidebar-active')} strokeWidth={1.85} />
            <span className={cn(fade, 'truncate')}>{item.label}</span>
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${item.label} submenu`}
            tabIndex={collapsed ? -1 : undefined}
            onClick={() => setToggled({ path: pathname, open: { ...overrides, [item.label]: !open } })}
            className={cn(
              fade,
              'absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-sidebar-foreground/60 transition hover:bg-sidebar-hover hover:text-sidebar-active',
              collapsed && 'pointer-events-none',
            )}
          >
            <ChevronRight aria-hidden className={cn('h-4 w-4 transition-transform duration-200', open && 'rotate-90')} />
          </button>
        </div>
        {/* Closed rows are inert (not focusable, not announced); the grid-rows trick animates the height. */}
        <div id={panelId} inert={!open} className={cn('grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none', open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
          <div className="min-h-0 overflow-hidden">
            <div
              className={cn(
                'mt-0.5 space-y-0.5 border-l transition-[margin,padding,border-color] duration-300 ease-out motion-reduce:transition-none',
                collapsed ? 'ml-0 border-transparent pl-0' : 'ml-[21px] border-border pl-2',
              )}
            >
              {kids.map((child) => renderItem(child, true))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    // The admin panel's sidebar is always deep emerald — a business console beside the user app.
    <div className={cn('app-sidebar flex h-full flex-col bg-sidebar-bg text-sidebar-foreground', isAdminArea && 'admin-sidebar')}>
      {/* Brand: the logo stays put (centred in the closed rail); the name fades beside it. */}
      <div className="flex h-[68px] shrink-0 items-center px-5">
        <Link
          href={isAdminArea ? ADMIN_HOME_PATH : USER_HOME_PATH}
          onClick={onNavigate}
          aria-label="media_tool home"
          className="group flex min-w-0 items-center gap-3"
        >
          <span className="relative shrink-0">
            <span
              aria-hidden
              className="absolute inset-0 rounded-xl bg-accent/50 opacity-60 blur-lg transition-opacity duration-300 group-hover:opacity-100"
            />
            <Logo className="relative h-9 w-9 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3" />
          </span>
          <span className={cn(fade, 'min-w-0 leading-tight')}>
            <span className="block truncate text-[15px] font-semibold tracking-tight text-sidebar-active">media_tool</span>
            <span className="block truncate text-[11px] text-sidebar-foreground/70">
              {isAdminArea ? 'Administration' : 'Private library'}
            </span>
          </span>
        </Link>
      </div>

      {/* Navigation */}
      <nav aria-label="Main" className="app-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-3 py-3">
        {groups.map((group) => (
          <div key={group.label}>
            {group.label && (
              // Kept (faded) in the closed rail, so no row moves up or down when it closes.
              <p className={cn(fade, 'mb-1.5 truncate px-3 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/55')}>
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => (item.children ? renderParent(item) : renderItem(item)))}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer: storage, account, sign out (the cross-link is the menu's last section) */}
      <div className="app-safe-bottom shrink-0 border-t border-border px-3 pb-4 pt-3">
        {storageUsed !== null && (isAdminArea || pages.isOpen('/manage-storage')) && (
          // The storage card folds away (height and fade) in the closed rail.
          <div className={cn('grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out motion-reduce:transition-none', collapsed ? 'mb-0 grid-rows-[0fr] opacity-0' : 'mb-2 grid-rows-[1fr] opacity-100')} inert={collapsed}>
            <div className="min-h-0 overflow-hidden">
              <Link
                href={isAdminArea ? ADMIN_HOME_PATH : '/manage-storage'}
                onClick={onNavigate}
                className="gradient-border group block whitespace-nowrap rounded-xl bg-surface/80 px-3.5 py-3 transition-colors hover:bg-surface-elevated"
              >
                <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/70">
                  <HardDrive className="h-3.5 w-3.5 text-accent-2" />
                  Storage
                </div>
                <p className="mt-1.5 text-lg font-semibold tabular-nums leading-none text-sidebar-active">
                  {formatBytes(storageUsed)}
                </p>
                <p className="mt-1 text-[11px] text-sidebar-foreground/70">
                  {isAdminArea ? 'used across all accounts' : 'used across your library'}
                </p>
                <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-border">
                  <div className="h-full w-1/3 rounded-full bg-linear-to-r from-accent to-accent-2 transition-[width] duration-700 group-hover:w-1/2" />
                </div>
              </Link>
            </div>
          </div>
        )}

        {/* The account: avatar (stays put), then name and Sign out, which fade in the closed rail
            (Sign out is in the top bar's account menu as well). */}
        <div className="flex items-center gap-2.5 overflow-hidden rounded-xl border border-border bg-surface/60 p-2">
          {user && <Avatar name={user.name} src={user.avatarUrl} size="sm" />}
          {user && (
            <div className={cn(fade, 'min-w-0 flex-1 leading-tight')}>
              <p className="truncate text-[13px] font-medium text-sidebar-active">{user.name}</p>
              <p className="truncate text-[11px] text-sidebar-foreground/70">{accountLabel(user)}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            data-tooltip="Sign out"
            data-tooltip-side="right"
            tabIndex={collapsed ? -1 : undefined}
            className={cn(
              fade,
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sidebar-foreground/70 transition hover:bg-danger/10 hover:text-danger',
              collapsed && 'pointer-events-none',
            )}
          >
            <LogOut className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>
      </div>
    </div>
  );
}

type SidebarProps = Omit<SidebarContentProps, 'onNavigate'>;

/**
 * The desktop navigation rail, shown from `lg` up. Narrower than that the same content is
 * opened as a drawer from the header's menu button (see MobileDrawer).
 *
 * Opening and closing is one smooth slide of its width (globals.css, .sidebar-width); the content
 * keeps a single layout throughout (SidebarContent), so nothing jumps or flashes on the way.
 */
export function Sidebar(props: SidebarProps) {
  const collapsed = Boolean(props.collapsed);
  /**
   * The width animates only once the page has settled: the saved choice is restored just after
   * mount (AdminShell), and that must simply be the starting state, not a slide on every load.
   */
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setIsReady(true), 400);
    return () => window.clearTimeout(t);
  }, []);

  // React has taken over from the server HTML: the <head> mark's stand-in styling can stand down.
  const [isHydrated, setIsHydrated] = useState(false);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsHydrated(true);
  }, []);

  return (
    <aside
      data-hydrated={isHydrated || undefined}
      className={cn(
        'app-rail relative z-40 hidden shrink-0 border-r border-border lg:block',
        isReady && 'sidebar-width',
        collapsed ? 'w-[76px]' : 'w-60 xl:w-64',
      )}
    >
      {/* Clipped, so the words fading out never spill over the page while the rail narrows. */}
      <div className="h-full overflow-hidden">
        <SidebarContent {...props} />
      </div>
      {/* Open / close: a small round handle; inside the rail when open, on its edge when closed. */}
      {props.onToggleCollapsed && (
        <button
          type="button"
          onClick={props.onToggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          className={cn(
            'absolute top-[19px] z-10 flex h-[30px] w-[30px] items-center justify-center rounded-full border border-border bg-surface-elevated text-sidebar-foreground/70 transition-[right,background-color,border-color,color] duration-300 hover:border-[#6bb3e2] hover:bg-[#6bb3e2] hover:text-white',
            // Open: tucked inside the rail beside the brand. Closed: on the edge (no room inside).
            collapsed ? '-right-[15px]' : 'right-3',
          )}
        >
          <ChevronsLeft className={cn('h-[18px] w-[18px] transition-transform duration-300', collapsed && 'rotate-180')} />
        </button>
      )}
    </aside>
  );
}
