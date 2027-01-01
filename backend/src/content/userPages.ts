import type { PageAudience } from '../utils/audience';

/**
 * The registry of user-facing pages: the landing page and every real page a signed-in user can open,
 * with its address.
 * What a page *is* lives here, in code; whether it is open to users lives in the database
 * (PageConfig), where an administrator switches it in Admin → Manage Pages — or, for Games and Kid Games,
 * in their feature's own switch (`section`). A page is open to someone
 * when it is switched on AND meant for their age (`audience`).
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
  /**
   * Who it is for, by age. Anything but 'all' needs an account: a signed-out visitor has no known age
   * (`openToVisitors` makes an exception).
   */
  audience: PageAudience;
  /** A website page visitors may open although it has an age limit: the limit applies to signed-in users only. */
  openToVisitors?: boolean;
  /** The page this one belongs to: hiding that page closes this one too. */
  parent?: string;
  /** Part of the website (its header and footer), not of the user app. Visitors open it without signing in, unless `audience` limits it. */
  isPublic?: boolean;
  /**
   * The website section whose switch (Admin → Manage Games) opens and closes this page. It is the page's
   * only switch: PageConfig.enabled is not used for such a page.
   */
  section?: string;
}

export const LANDING_ROUTE = '/';

export const USER_PAGES: readonly UserPage[] = [
  { pageKey: 'landing', title: 'Landing page', description: 'The public home page of the website.', route: LANDING_ROUTE, icon: 'landing', category: 'website', sortOrder: 5, audience: 'all', isPublic: true },
  { pageKey: 'dashboard', title: 'Dashboard', description: 'The user’s home page after signing in.', route: '/dashboard', icon: 'dashboard', category: 'library', sortOrder: 10, audience: 'all' },
  { pageKey: 'manage-storage', title: 'Storage Management', description: 'Space used and the largest files. Folders, Media, Documents and Trash belong to it.', route: '/manage-storage', icon: 'storage', category: 'library', sortOrder: 20, audience: 'adult' },
  { pageKey: 'folders', title: 'Folders', description: 'Personal folders and the files in them.', route: '/folders', icon: 'folders', category: 'library', sortOrder: 30, audience: 'adult', parent: 'manage-storage' },
  { pageKey: 'media', title: 'Media', description: 'The user’s photos and videos.', route: '/media', icon: 'media', category: 'library', sortOrder: 40, audience: 'adult', parent: 'manage-storage' },
  { pageKey: 'documents', title: 'Documents', description: 'The user’s documents, with previews.', route: '/documents', icon: 'documents', category: 'library', sortOrder: 50, audience: 'adult', parent: 'manage-storage' },
  { pageKey: 'trash', title: 'Trash', description: 'Deleted files and folders, to restore or remove for good.', route: '/trash', icon: 'trash', category: 'library', sortOrder: 60, audience: 'adult', parent: 'manage-storage' },
  { pageKey: 'activity', title: 'Activity', description: 'The user’s own activity history.', route: '/activity', icon: 'activity', category: 'library', sortOrder: 70, audience: 'adult' },
  { pageKey: 'calculations', title: 'Smart Calculation', description: 'Reads a photo of a bill into an item list and works out the total. Only for users aged 18 and over.', route: '/calculations', icon: 'calculations', category: 'library', sortOrder: 75, audience: 'adult' },
  { pageKey: 'courses', title: 'Courses', description: 'Choose a class and subject to learn. Only for users under 18.', route: '/courses', icon: 'courses', category: 'learning', sortOrder: 80, audience: 'minor' },
  { pageKey: 'classes', title: 'Classes & lessons', description: 'Class, subject, chapter and lesson pages. Courses opens its lessons here. For users under 18, and visitors who aren’t signed in.', route: '/classes', icon: 'classes', category: 'learning', sortOrder: 90, audience: 'minor', isPublic: true, openToVisitors: true },
  { pageKey: 'knowledge', title: 'Knowledge Hub', description: 'Published knowledge articles. Only for signed-in users aged 18 and over.', route: '/knowledge', icon: 'knowledge', category: 'learning', sortOrder: 100, audience: 'adult', isPublic: true },
  { pageKey: 'games', title: 'Games', description: 'The games library and every game in it.', route: '/games', icon: 'games', category: 'games', sortOrder: 110, audience: 'all', section: 'games' },
  { pageKey: 'kid-games', title: 'Kid Games', description: 'Children’s learning games, by class and subject.', route: '/kid-games', icon: 'kid-games', category: 'games', sortOrder: 120, audience: 'all', section: 'kid-games' },
  { pageKey: 'profile', title: 'Profile', description: 'Name, photo and password.', route: '/profile', icon: 'profile', category: 'account', sortOrder: 130, audience: 'all' },
  { pageKey: 'settings', title: 'Settings', description: 'Account, appearance and preferences.', route: '/settings', icon: 'settings', category: 'account', sortOrder: 140, audience: 'all' },
];
