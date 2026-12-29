import type { AdminContentItem, ContentType, UpdateContentInput } from '@/lib/api/adminContent';
import type { ManagedPage } from '@/lib/api/pages';
import { APP_AREA_SECTIONS, CUSTOM_SECTION_EFFECT, FEATURE_SECTIONS, SECTION_EFFECTS } from '../../../lib/content/sections';

/**
 * Admin → Manage Pages: what belongs to which page, and what its switches do. The pages come from the
 * server (backend/src/content/userPages.ts), the sections from the content catalog; this module only
 * says which catalog entries are the sections of which page, so a page never lists another one's.
 *
 * Everything in the admin panel has one switch, in one place. What another screen owns (games, classes,
 * subjects, lesson courses) is shown here with its state and a link to that screen, never a second switch.
 *
 * Relative runtime imports only: the frontend tests run this outside Next.js.
 */

/** Something the page selector offers: a page, or a part of the site that is no page of its own. */
export interface PageOption {
  key: string;
  title: string;
  description: string;
  route: string;
  icon: string;
  group: string;
  /** Null: not a page, so there is nothing to enable or disable as a whole. */
  page: ManagedPage | null;
}

const GROUP_LABELS: Record<ManagedPage['category'], string> = { website: 'Website', library: 'Library', learning: 'Learning', games: 'Games', account: 'Account' };

/** Managed in the same place as pages, though it is none: it has links to switch, but no page switch. */
const SITE_PARTS: readonly PageOption[] = [
  { key: 'navigation', title: 'Navigation', description: 'The links and buttons in the website’s header.', route: '/', icon: 'navigation', group: 'Across the site', page: null },
];

export const pageOptions = (pages: readonly ManagedPage[]): PageOption[] => [
  ...pages.map((page) => ({ key: page.pageKey, title: page.title, description: page.description, route: page.route, icon: page.icon, group: GROUP_LABELS[page.category], page })),
  ...SITE_PARTS,
];

/** Instant, case-insensitive search by name or address; an empty search is everything. */
export function searchPages(options: readonly PageOption[], query: string): PageOption[] {
  const term = query.trim().toLowerCase();
  // Names written with or without a space or hyphen are the same name ("kidgames", "kid-games").
  const plain = (text: string) => text.toLowerCase().replace(/[\s-]+/g, '');
  if (!term) return [...options];
  return options.filter((o) => o.title.toLowerCase().includes(term) || (plain(term) !== '' && plain(o.title).includes(plain(term))) || o.route.includes(term));
}

export interface PageSectionsInfo {
  /** The catalog entries that are this page's sections. */
  type: ContentType;
  /** What one of them is called. */
  noun: string;
  plural: string;
  hint: string;
  /** New ones can be added here. */
  canAdd?: boolean;
}

const PAGE_SECTIONS: Readonly<Record<string, PageSectionsInfo>> = {
  landing: { type: 'section', noun: 'section', plural: 'sections', hint: 'The blocks of the home page, from top to bottom.', canAdd: true },
  dashboard: { type: 'dashboard_widget', noun: 'section', plural: 'sections', hint: 'The blocks of every user’s dashboard, from top to bottom.' },
  navigation: { type: 'nav_item', noun: 'link', plural: 'links', hint: 'The header’s links and buttons, from left to right.' },
};

/** Null: the page has no sections of its own; it is one piece. */
export const sectionsOf = (pageKey: string): PageSectionsInfo | null => PAGE_SECTIONS[pageKey] ?? null;

/** A screen that owns something this one only shows. */
export interface Owner {
  href: string;
  label: string;
}

const GAMES_OWNER: Owner = { href: '/admin/games', label: 'Manage Games' };
const KID_GAMES_OWNER: Owner = { href: '/admin/games?tab=kid-games', label: 'Manage Games' };

/** Games and Kid Games: Manage Games switches these pages, and everything on them. */
export const pageOwner = (pageKey: string): Owner | null => (pageKey === 'games' ? GAMES_OWNER : pageKey === 'kid-games' ? KID_GAMES_OWNER : null);

/** Pages whose content is managed on a screen of its own. */
export const CONTENT_SCREENS: Readonly<Record<string, Owner & { what: string }>> = {
  games: { ...GAMES_OWNER, what: 'The games' },
  'kid-games': { ...KID_GAMES_OWNER, what: 'The Kid Games' },
  courses: { href: '/admin/courses', label: 'Manage Courses', what: 'The classes and their courses' },
  classes: { href: '/admin/courses', label: 'Manage Courses', what: 'The classes and their courses' },
  knowledge: { href: '/admin/knowledge', label: 'Knowledge Articles', what: 'The articles' },
};

/** Defined by the app and only ever on or off: "enabled" is their one switch. */
const FIXED = new Set<ContentType>(['dashboard_widget', 'nav_item']);

/** Games / Kid Games on the landing page: shown there only when their block is on as well (showOnLanding). */
export const isFeatureBlock = (s: Pick<AdminContentItem, 'type' | 'key' | 'source'>) => s.type === 'section' && s.source === 'code' && FEATURE_SECTIONS.has(s.key);
const available = (s: AdminContentItem) => s.isEnabled && s.isVisible;

/** The Games and Kid Games blocks of the landing page and the user dashboard belong to Manage Games. */
export function sectionOwner(s: AdminContentItem): Owner | null {
  return isFeatureBlock(s) || (s.type === 'dashboard_widget' && FEATURE_SECTIONS.has(s.key)) ? pageOwner(s.key) : null;
}

/** Its own switch, whatever else it may need (blockedBy). */
export function isSectionEnabled(s: AdminContentItem): boolean {
  if (FIXED.has(s.type)) return s.isEnabled;
  return available(s) && (!isFeatureBlock(s) || s.showOnLanding);
}

/** What to save to put a section in that state. */
export function sectionPatch(s: AdminContentItem, on: boolean): UpdateContentInput {
  if (FIXED.has(s.type)) return { isEnabled: on };
  return on ? { isEnabled: true, isVisible: true } : { isEnabled: false };
}

/** What disabling a section does, for the confirmation: the page it leaves, and anything that goes with it. */
export function disableEffect(s: AdminContentItem): string {
  switch (s.type) {
    case 'section': {
      const base = 'This section will no longer appear on the page.';
      const effect = s.source === 'admin' ? CUSTOM_SECTION_EFFECT : SECTION_EFFECTS[s.key];
      return effect && effect !== 'Home page block' && effect !== CUSTOM_SECTION_EFFECT ? `${base} It switches off: ${effect}.` : base;
    }
    case 'dashboard_widget':
      return 'This section will no longer appear on users’ dashboards. Nothing they own is affected.';
    case 'nav_item':
      return 'This link will no longer appear in the website’s header.';
    default:
      return 'It will no longer appear for users.';
  }
}

/** The same for archiving or deleting one, which may be off already. */
export function removeEffect(s: AdminContentItem): string {
  return isSectionEnabled(s) ? disableEffect(s) : 'It leaves this list.';
}

/** Dashboard blocks and header links that only show while something else is on: the key of that landing section. */
const WIDGET_NEEDS: Readonly<Record<string, string>> = { games: 'games', 'kid-games': 'kid-games', learning: 'kid-games' };
const LINK_NEEDS: Readonly<Record<string, string>> = { home: 'hero', features: 'features', games: 'games', 'kid-games': 'kid-games', faq: 'faq', pricing: 'pricing' };

/** What keeps a block or link from showing, whatever its own switch says: the section or feature it needs is off. */
export function blockedBy(s: AdminContentItem, landing: readonly AdminContentItem[]): { reason: string; fix: Owner } | null {
  const key = s.type === 'nav_item' ? LINK_NEEDS[s.key] : s.type === 'dashboard_widget' ? WIDGET_NEEDS[s.key] : undefined;
  const needed = key ? landing.find((x) => x.key === key) : undefined;
  if (!key || !needed || available(needed)) return null;
  if (key in APP_AREA_SECTIONS) return { reason: `Off because ${needed.title} is off.`, fix: pageOwner(key)! };
  return { reason: `Off because ${needed.title} is off on the landing page.`, fix: { href: '/admin/pages?page=landing', label: 'Landing page' } };
}

/** The one state an administrator sees: on means users see it. */
export const isShown = (s: AdminContentItem, landing: readonly AdminContentItem[]) => isSectionEnabled(s) && !blockedBy(s, landing);

export type SectionFilter = 'all' | 'on' | 'off';

/** Searched by name only: a word in some description (“previews”) is not what was asked for (“review”). */
export function filterSections(items: readonly AdminContentItem[], filter: SectionFilter, query: string, landing: readonly AdminContentItem[] = []): AdminContentItem[] {
  const term = query.trim().toLowerCase();
  return items
    .filter((s) => filter === 'all' || (filter === 'on') === isShown(s, landing))
    .filter((s) => !term || [s.title, s.key].some((text) => text.toLowerCase().includes(term)));
}
