/**
 * Which pages of the user app are closed to the person looking (Admin → Manage Pages, and their
 * age), as the server decided it. One shape and one rule for the server gate and the app's navigation. A pure module.
 */
export interface PageAccess {
  /** Closed addresses ("/games"), with everything below them. Always empty for administrators. */
  hidden: readonly string[];
  /** Where to go instead of a closed page. */
  home: string;
}

/** Nothing closed: before the server has answered, or when it can't (it still checks every request). */
export const ALL_PAGES_OPEN: PageAccess = { hidden: [], home: '/dashboard' };

/** Whether an address can be opened: "/games/ludo?x=1" follows "/games". */
export function isPathOpen(access: PageAccess, href: string): boolean {
  const path = href.split(/[?#]/)[0];
  return !access.hidden.some((route) => path === route || path.startsWith(`${route}/`));
}

/** The page each dashboard block belongs to: the block goes when its page is hidden. */
export const WIDGET_PAGE: Readonly<Record<string, string>> = {
  stats: '/manage-storage',
  storage: '/manage-storage',
  'recent-files': '/media',
  'recent-activity': '/activity',
  games: '/games',
  'kid-games': '/kid-games',
  // Class and course progress: for whoever has the classes. (Its Kid Games switch is in catalog.dashboardWidgets.)
  learning: '/classes',
  classes: '/classes',
  'recent-folders': '/folders',
};
