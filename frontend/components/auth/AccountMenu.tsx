'use client';

import { ChevronDown, Globe, LayoutDashboard, LogOut, Settings, User } from 'lucide-react';
import { accountLabel } from '@/lib/auth/account';
import { ADMIN_HOME_PATH, USER_HOME_PATH } from '@/lib/auth/routes';
import { useAuth } from '@/lib/auth/AuthContext';
import { usePageAccess } from '@/lib/navigation/usePageAccess';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { useLogoutPrompt } from '@/components/auth/LogoutPrompt';
import { DropdownMenu, type DropdownMenuItem } from '@/components/ui/DropdownMenu';
import { Avatar } from '@/components/ui/Avatar';

/**
 * The signed-in account's menu: avatar and name as the trigger, the address in its header, then
 * where the account can go and Sign out. One menu for the app's top bar and the public site's
 * header, so it reads the same everywhere a signed-in person sees it.
 *
 *  - `app`: inside the user app or the admin panel — Profile, Settings, Visit website.
 *  - `site`: on the public website — the viewer's own area (Dashboard or Admin panel), Profile, Settings.
 *
 * Must sit inside a LogoutPromptProvider: Sign out asks before it signs anyone out.
 */
export function AccountMenu({ place, isAdminArea = false }: { place: 'app' | 'site'; isAdminArea?: boolean }) {
  const { user, isAdmin } = useAuth();
  const router = useNavigationRouter();
  const pages = usePageAccess();
  const { requestLogout } = useLogoutPrompt();
  const name = user?.name ?? user?.email ?? 'Account';

  const items: DropdownMenuItem[] = [];
  if (place === 'site') {
    if (isAdmin) items.push({ label: 'Admin panel', icon: <LayoutDashboard className="h-4 w-4" />, onClick: () => router.push(ADMIN_HOME_PATH) });
    else if (pages.isOpen(USER_HOME_PATH)) items.push({ label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, onClick: () => router.push(USER_HOME_PATH) });
    // The dashboard is hidden: the way back into the app is its first open page.
    else items.push({ label: 'My library', icon: <LayoutDashboard className="h-4 w-4" />, onClick: () => router.push(pages.home) });
  }
  if (pages.isOpen('/profile')) items.push({ label: 'Profile', icon: <User className="h-4 w-4" />, onClick: () => router.push('/profile') });
  if (pages.isOpen('/settings')) {
    items.push({
      label: 'Settings',
      icon: <Settings className="h-4 w-4" />,
      // Each area's own settings: the admin panel keeps the administrator inside it.
      onClick: () => router.push(isAdminArea || (place === 'site' && isAdmin) ? '/admin/settings' : '/settings'),
    });
  }
  if (place === 'app' && pages.isOpen('/')) {
    // The public website, open to signed-in users and administrators alike (proxy.ts).
    items.push({ label: 'Visit website', icon: <Globe className="h-4 w-4" />, onClick: () => router.push('/') });
  }
  items.push({ label: 'Sign out', icon: <LogOut className="h-4 w-4" />, onClick: requestLogout, danger: true, divider: true });

  return (
    // The avatar and name are the trigger rather than a label beside one: it is the target people
    // already aim at, and a lone caret next to it would be a second, smaller thing to hit.
    <DropdownMenu
      triggerSize="auto"
      triggerLabel="Account menu"
      sheetTitle="Account"
      triggerClassName="gap-2 rounded-full border border-border bg-background/60 p-1 hover:border-border-strong hover:bg-surface-hover sm:pr-3"
      width={224}
      trigger={
        <>
          <Avatar name={name} src={user?.avatarUrl} size="sm" />
          <span className="hidden max-w-36 truncate text-xs font-medium text-foreground sm:inline">{name}</span>
          <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted sm:inline" aria-hidden />
        </>
      }
      header={
        <div className="border-b border-border px-3 py-2.5">
          <p className="truncate text-sm font-medium text-foreground">{user?.name ?? 'Account'}</p>
          {/* The signed-in address only — never a role, an id, or anything else about the account. */}
          <p className="truncate text-xs text-muted">{user ? accountLabel(user) : null}</p>
        </div>
      }
      items={items}
    />
  );
}
