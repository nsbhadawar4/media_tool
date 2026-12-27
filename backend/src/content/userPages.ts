/**
 * The registry of user-facing pages: the landing page and every real page a signed-in user can open,
 * with its address.
 * What a page *is* lives here, in code; whether it is open to users lives in the database
 * (PageConfig), where an administrator switches it in Admin → Manage Pages.
 *
 * Adding a page to the app: add it here and give its folder a layout with
 * <PageGate route="…"> (frontend/tests/pageVisibility.test.ts fails until both are done).
 *
 * Not listed, on purpose: contact (a Landing page section's switch closes it), privacy and terms, which
 * must stay reachable, and the sign-in / onboarding flow, which nobody could do without.
 */
export const PAGE_CATEGORIES = ['website', 'library', 'learning', 'games', 'account'] as const;
export type PageCategory = (typeof PAGE_CATEGORIES)[number];

export interface UserPage {
  pageKey: string;
  title: string;
  description: string;
  /** The page's address; everything below it ("/games/ludo") belongs to the page too. */
  route: string;
  /** Icon name; the frontend maps it to a component (components/admin/pages/pageIcons.ts). */
  icon: string;
  category: PageCategory;
  sortOrder: number;
  /** Visitors can open it without signing in: hidden, it closes for them as well. */
  isPublic?: boolean;
  /** The website section that is also this feature's master switch (Content → Games / Kid Games). */
  section?: string;
}

export const LANDING_ROUTE = '/';

export const USER_PAGES: readonly UserPage[] = [
  { pageKey: 'landing', title: 'Landing page', description: 'The public home page. Hidden, visitors get the sign-in form and signed-in users their own area.', route: LANDING_ROUTE, icon: 'landing', category: 'website', sortOrder: 5, isPublic: true },
  { pageKey: 'dashboard', title: 'Dashboard', description: 'The user’s home page after signing in.', route: '/dashboard', icon: 'dashboard', category: 'library', sortOrder: 10 },
  { pageKey: 'manage-storage', title: 'Storage Management', description: 'Space used, by kind of file, and the largest files.', route: '/manage-storage', icon: 'storage', category: 'library', sortOrder: 20 },
  { pageKey: 'folders', title: 'Folders', description: 'Personal folders and the files in them.', route: '/folders', icon: 'folders', category: 'library', sortOrder: 30 },
  { pageKey: 'media', title: 'Media', description: 'The user’s photos and videos.', route: '/media', icon: 'media', category: 'library', sortOrder: 40 },
  { pageKey: 'documents', title: 'Documents', description: 'The user’s documents, with previews.', route: '/documents', icon: 'documents', category: 'library', sortOrder: 50 },
  { pageKey: 'trash', title: 'Trash', description: 'Deleted files and folders, to restore or remove for good.', route: '/trash', icon: 'trash', category: 'library', sortOrder: 60 },
  { pageKey: 'activity', title: 'Activity', description: 'The user’s own activity history.', route: '/activity', icon: 'activity', category: 'library', sortOrder: 70 },
  { pageKey: 'courses', title: 'Courses', description: 'Choose a class and subject to learn.', route: '/courses', icon: 'courses', category: 'learning', sortOrder: 80 },
  { pageKey: 'classes', title: 'Classes & lessons', description: 'Class, subject, chapter and lesson pages. Courses opens its lessons here. Also open to visitors.', route: '/classes', icon: 'classes', category: 'learning', sortOrder: 90, isPublic: true },
  { pageKey: 'knowledge', title: 'Knowledge Hub', description: 'Published knowledge articles. Also open to visitors.', route: '/knowledge', icon: 'knowledge', category: 'learning', sortOrder: 100, isPublic: true },
  { pageKey: 'games', title: 'Games', description: 'The games library and every game in it.', route: '/games', icon: 'games', category: 'games', sortOrder: 110, section: 'games' },
  { pageKey: 'kid-games', title: 'Kid Games', description: 'Children’s learning games, by class and subject.', route: '/kid-games', icon: 'kid-games', category: 'games', sortOrder: 120, section: 'kid-games' },
  { pageKey: 'profile', title: 'Profile', description: 'Name, photo and password.', route: '/profile', icon: 'profile', category: 'account', sortOrder: 130 },
  { pageKey: 'settings', title: 'Settings', description: 'Account, appearance and preferences.', route: '/settings', icon: 'settings', category: 'account', sortOrder: 140 },
];
