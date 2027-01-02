import {
  Activity,
  Archive,
  BarChart3,
  BookOpenCheck,
  FileText,
  FolderClosed,
  Gamepad2,
  GraduationCap,
  HardDrive,
  Image as ImageIcon,
  FileClock,
  FilePlus2,
  LayoutDashboard,
  Library,
  ListChecks,
  type LucideIcon,
  NotebookPen,
  PanelsTopLeft,
  Puzzle,
  ReceiptText,
  Settings,
  Star,
  Trash2,
  Upload,
  UserRound,
  Users,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /**
   * A destination in the target navigation whose page does not exist yet. The sidebar shows it
   * as a disabled "Soon" row and the mobile tab bar leaves it out; adding the page is a matter
   * of deleting this flag.
   */
  planned?: boolean;
  /** The website section that opens or closes this area (/admin/content/sections). */
  section?: string;
  /** Lit only on this exact path, not below it (an overview whose sub-pages have their own entries). */
  exact?: boolean;
  /** Pages below this path that have their own entry (with everything below them), so this one doesn't light up with them. */
  except?: readonly string[];
}

export interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

/**
 * The storage system: a section of its own, the same for users and administrators. A navigation
 * grouping only: every page keeps its own route.
 */
const STORAGE_GROUP: NavGroup = {
  label: 'Storage',
  items: [
    { href: '/manage-storage', label: 'Storage', icon: HardDrive },
    { href: '/folders', label: 'Folders', icon: FolderClosed },
    { href: '/media', label: 'Media', icon: ImageIcon },
    { href: '/documents', label: 'Documents', icon: FileText },
  ],
};

/**
 * One source of truth for navigation, read by both the desktop sidebar and the mobile tab
 * bar. Order matters on mobile: the first `TAB_SLOTS` entries get a tab, the rest move
 * behind "More".
 *
 * The user application never lists an admin destination; administrators reach the admin
 * panel through the sidebar's separate cross-link. Trash and the full activity log are not
 * in the user nav either: they are reached from the dashboard (storage card, "View all"
 * activity) and from Settings, which keeps the sidebar to the library itself.
 */
export const USER_NAV_GROUPS: readonly NavGroup[] = [
  {
    label: 'Library',
    items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  STORAGE_GROUP,
  {
    // Bills read into item lists and totals. A feature of its own, for users aged 18 and over.
    label: 'Smart Calculation',
    items: [
      { href: '/calculations', label: 'Upload Bill', icon: Upload, exact: true },
      { href: '/calculations/bills', label: 'Uploaded Bills', icon: ReceiptText },
      { href: '/calculations/saved', label: 'Saved Lists', icon: ListChecks },
      { href: '/calculations/trash', label: 'Deleted Bills', icon: Trash2 },
    ],
  },
  {
    // Courses follow Manage Courses alone: never hidden by the Kid Games switch.
    label: 'Courses',
    items: [{ href: '/courses', label: 'Courses', icon: BookOpenCheck }],
  },
  {
    label: 'Games',
    items: [{ href: '/games', label: 'Games', icon: Gamepad2, section: 'games' }],
  },
  {
    label: 'Knowledge Hub',
    items: [{ href: '/knowledge', label: 'Knowledge Hub', icon: Library }],
  },
  {
    label: 'Learning',
    items: [
      { href: '/classes', label: 'Classes', icon: GraduationCap },
      { href: '/kid-games', label: 'Kid Games', icon: Puzzle, section: 'kid-games' },
    ],
  },
  {
    label: 'Account',
    items: [
      { href: '/profile', label: 'Profile', icon: UserRound },
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const ADMIN_NAV_GROUPS: readonly NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/admin/analytics', label: 'Analytics', icon: BarChart3, planned: true },
    ],
  },
  {
    label: 'Manage',
    items: [
      { href: '/admin/users', label: 'Users', icon: Users },
      // The classes (with their subjects) on the website, the user dashboard and Kid Games.
      { href: '/admin/courses', label: 'Manage Courses', icon: GraduationCap },
      // Hand-written courses (chapters, lessons, questions) — independent of the AI Course Generator.
      { href: '/admin/manual-courses', label: 'Manual Courses', icon: NotebookPen },
      { href: '/admin/activity', label: 'User activity', icon: Activity },
      { href: '/admin/reviews', label: 'Reviews', icon: Star },
    ],
  },
  {
    // Two separate places: what was intentionally archived, and what was deleted (restorable until
    // deleted forever). Classes, subjects, courses, chapters, Kid Games, games and sections.
    label: 'Content management',
    items: [
      { href: '/admin/archive', label: 'Archive', icon: Archive },
      { href: '/admin/trash', label: 'Trash / Deleted', icon: Trash2 },
    ],
  },
  // Shared with the user app: an administrator's own files live in the same library pages
  // (see ADMIN_LIBRARY_PATH), so these are the existing routes, not /admin copies.
  STORAGE_GROUP,
  {
    // Knowledge Hub: articles (history, general knowledge, science, music…) shown to visitors at
    // /knowledge. Status tabs and categories live on the list page itself.
    label: 'Knowledge Hub',
    items: [
      { href: '/admin/knowledge', label: 'Knowledge Articles', icon: Library, except: ['/admin/knowledge/new', '/admin/knowledge/drafts'] },
      { href: '/admin/knowledge/new', label: 'Add New', icon: FilePlus2 },
      { href: '/admin/knowledge/drafts', label: 'Drafts', icon: FileClock },
    ],
  },
  {
    // The content-management pages (one per kind of entry). Their counts are on the Dashboard.
    label: 'Website & content',
    items: [
      // Which user-facing pages are open, with the sections of the home page and the user dashboard, and the header's links.
      { href: '/admin/pages', label: 'Manage Pages', icon: PanelsTopLeft },
      // Games and Kid Games: the only place they are switched on or off.
      { href: '/admin/games', label: 'Manage Games', icon: Gamepad2 },
      { href: '/admin/content/subjects', label: 'Subjects', icon: Library },
      { href: '/admin/content/courses', label: 'Lesson courses', icon: BookOpenCheck },
    ],
  },
  {
    label: 'System',
    items: [{ href: '/admin/settings', label: 'Settings', icon: Settings }],
  },
];

/**
 * The groups without areas whose website section is switched off, and without pages closed to
 * the viewer — hidden by an administrator or not for their age (`isPageOpen`, from usePageAccess).
 * A group with nothing left goes.
 */
export function openNavGroups(groups: readonly NavGroup[], isSectionOn: (key: string) => boolean, isPageOpen: (href: string) => boolean = () => true): NavGroup[] {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => (!item.section || isSectionOn(item.section)) && isPageOpen(item.href)) }))
    .filter((group) => group.items.length > 0);
}

/** Flat list of real pages in display order — what the mobile tab bar slices into tabs and "More". */
export function liveNavItems(groups: readonly NavGroup[]): NavItem[] {
  return groups.flatMap((group) => group.items).filter((item) => !item.planned);
}

/**
 * Four destinations plus "More" is the most a bottom bar holds before the labels start
 * truncating on a narrow phone.
 */
export const TAB_SLOTS = 4;

/** `/folders` must not light up for `/foldersomething`, hence the trailing slash. */
export function isNavItemActive(pathname: string, href: string, exact = false, except: readonly string[] = []): boolean {
  if (except.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return false;
  return pathname === href || (!exact && pathname.startsWith(`${href}/`));
}
