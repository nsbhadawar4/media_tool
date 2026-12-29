/**
 * Admin → Manage Pages: the page selector finds pages, each page lists only its own sections, and a
 * section's one switch changes only what an administrator is told it changes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { USER_PAGES } from '../../backend/src/content/userPages';
import { PAGE_ICONS } from '../components/admin/pages/pageIcons';
import { blockedBy, CONTENT_SCREENS, disableEffect, filterSections, isSectionEnabled, isShown, pageOptions, pageOwner, searchPages, sectionOwner, sectionPatch, sectionsOf } from '../components/admin/pages/sectionRules';
import type { AdminContentItem } from '../lib/api/adminContent';
import type { ManagedPage } from '../lib/api/pages';

const pages: ManagedPage[] = USER_PAGES.map((p) => ({
  pageKey: p.pageKey, title: p.title, description: p.description, route: p.route, icon: p.icon, category: p.category, audience: p.audience, sortOrder: p.sortOrder,
  enabled: true, isSystemPage: true, closedBy: null, createdAt: '', updatedAt: '', updatedBy: null,
}));
const options = pageOptions(pages);
const find = (query: string) => searchPages(options, query).map((o) => o.title);
const item = (over: Partial<AdminContentItem>): AdminContentItem => ({
  id: over.key ?? 'x', type: 'section', key: 'x', title: 'X', description: '', classLevel: null, subject: null, thumbnailUrl: null, glyph: null, difficulty: null, gameType: null, courseId: null,
  order: 1, isEnabled: true, isVisible: true, showOnLanding: true, featured: false, source: 'code', draft: false, archivedAt: null, createdAt: '', updatedAt: '', updatedBy: null, ...over,
});

test('the selector offers every registered page once, with an icon, plus Navigation', () => {
  assert.deepEqual(options.map((o) => o.key), [...USER_PAGES.map((p) => p.pageKey), 'navigation']);
  for (const o of options) assert.ok(PAGE_ICONS[o.icon], `${o.key}: icon ${o.icon}`);
  assert.deepEqual(options.filter((o) => !o.page).map((o) => o.key), ['navigation'], 'no page switch on what is no page');
});

test('page search: by name or address, any case, instantly narrowed', () => {
  assert.deepEqual(find('game'), ['Games', 'Kid Games']);
  assert.deepEqual(find('COURSE'), ['Courses']);
  assert.deepEqual(find('dash'), ['Dashboard']);
  assert.deepEqual(find('dashboard'), ['Dashboard']);
  assert.deepEqual(find('class'), ['Classes & lessons']);
  assert.deepEqual(find('  kidgames '), ['Kid Games']);
  assert.deepEqual(find('/manage-storage'), ['Storage Management']);
  assert.deepEqual(find('zzz'), []);
  assert.deepEqual(find('-'), ['Storage Management', 'Kid Games'], 'punctuation alone matches addresses only');
  assert.equal(find('').length, options.length);
});

test('each page lists its own kind of section and never another page’s', () => {
  const type = (key: string) => sectionsOf(key)?.type ?? null;
  assert.deepEqual(['landing', 'dashboard', 'navigation'].map(type), ['section', 'dashboard_widget', 'nav_item']);
  // Everything else is one piece, or is managed on a screen of its own, which the page links to.
  for (const key of ['games', 'kid-games', 'courses', 'classes', 'knowledge']) assert.ok(!type(key) && CONTENT_SCREENS[key], key);
  for (const key of ['profile', 'settings', 'manage-storage']) assert.ok(!type(key) && !CONTENT_SCREENS[key], key);
  assert.deepEqual(options.filter((o) => sectionsOf(o.key)?.canAdd).map((o) => o.key), ['landing'], 'sections can only be added where the site renders them');
});

test('one state per section, and the patch that reaches it', () => {
  for (const s of [item({}), item({ type: 'dashboard_widget' }), item({ type: 'nav_item' })]) {
    assert.equal(isSectionEnabled(s), true, s.type);
    const off = { ...s, ...sectionPatch(s, false) } as AdminContentItem;
    assert.equal(isSectionEnabled(off), false, s.type);
    assert.equal(isSectionEnabled({ ...off, ...sectionPatch(off, true) } as AdminContentItem), true, s.type);
  }
  // Hidden but enabled (Pricing, as the app ships it) is off, and one click turns it on.
  const pricing = item({ key: 'pricing', isVisible: false });
  assert.equal(isSectionEnabled(pricing), false);
  assert.deepEqual(sectionPatch(pricing, true), { isEnabled: true, isVisible: true });
});

test('Games and Kid Games are switched in Manage Games only', () => {
  assert.deepEqual(options.filter((o) => pageOwner(o.key)).map((o) => o.key), USER_PAGES.filter((p) => p.section).map((p) => p.pageKey), 'exactly the pages whose switch is a feature’s');
  for (const [key, href] of [['games', '/admin/games'], ['kid-games', '/admin/games?tab=kid-games']] as const) {
    assert.equal(pageOwner(key)?.href, href);
    assert.equal(sectionOwner(item({ key }))?.href, href, 'its landing page block');
    assert.equal(sectionOwner(item({ type: 'dashboard_widget', key }))?.href, href, 'its dashboard block');
  }
  assert.equal(sectionOwner(item({ key: 'faq' })), null);
  assert.equal(sectionOwner(item({ type: 'nav_item', key: 'games' })), null, 'the header link is Navigation’s');
  assert.equal(isSectionEnabled(item({ key: 'games', showOnLanding: false })), false, 'on the landing page only with its block on');
});

test('each switch is on one admin screen', () => {
  const root = path.join(__dirname, '..');
  const files = ['app/admin', 'components/admin'].flatMap((dir) => (readdirSync(path.join(root, dir), { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx')).map((f) => path.join(dir, f)));
  const using = (pattern: RegExp) => files.filter((f) => pattern.test(readFileSync(path.join(root, f), 'utf8'))).map((f) => path.basename(f)).sort();
  assert.deepEqual(using(/<CatalogManager\b/), ['GamesManager.tsx', 'page.tsx'], 'games, and subjects');
  assert.deepEqual(using(/<FeatureSurfaces\b/), ['CatalogManager.tsx']);
  assert.deepEqual(using(/showOnLanding: (on|v|true|false)\b/), ['CatalogManager.tsx', 'FeatureSurfaces.tsx']);
  assert.deepEqual(using(/change\.mutate\(\{ page/), ['PageCard.tsx'], 'pages');
  assert.deepEqual(using(/setVisibility\(cls\./), ['ClassManager.tsx'], 'classes');
  assert.equal(using(/useUserStatusAction\(\);/).length, 1, 'accounts');
});

test('the confirmation names wider effects', () => {
  assert.equal(disableEffect(item({ key: 'reviews' })), 'This section will no longer appear on the page.');
  assert.match(disableEffect(item({ key: 'contact' })), /Contact page/);
});

test('a block or link whose feature or section is off reads as off, says why, and links to the switch', () => {
  const landing = [item({ key: 'kid-games', title: 'Kid Games', isEnabled: false }), item({ key: 'faq', title: 'FAQ', isVisible: false }), item({ key: 'games', title: 'Games', showOnLanding: false })];
  const link = item({ type: 'nav_item', key: 'kid-games' });
  assert.deepEqual(blockedBy(link, landing), { reason: 'Off because Kid Games is off.', fix: { href: '/admin/games?tab=kid-games', label: 'Manage Games' } });
  assert.equal(isSectionEnabled(link), true, 'its own setting is kept');
  assert.equal(isShown(link, landing), false);
  assert.deepEqual(filterSections([link], 'on', '', landing), []);
  assert.deepEqual(blockedBy(item({ type: 'nav_item', key: 'faq' }), landing)?.fix.href, '/admin/pages?page=landing');
  assert.equal(blockedBy(item({ type: 'nav_item', key: 'games' }), landing), null, 'the link needs the feature, not its landing block');
});

test('section search and the On / Off filters', () => {
  const all = [item({ key: 'hero', title: 'Hero' }), item({ key: 'reviews', title: 'Reviews', isEnabled: false }), item({ key: 'faq', title: 'FAQ', description: 'With previews' })];
  const keys = (filter: 'all' | 'on' | 'off', q = '') => filterSections(all, filter, q).map((s) => s.key);
  assert.deepEqual(keys('all'), ['hero', 'reviews', 'faq']);
  assert.deepEqual(keys('on'), ['hero', 'faq']);
  assert.deepEqual(keys('off'), ['reviews']);
  assert.deepEqual(keys('all', 'REVIEW'), ['reviews']);
  assert.deepEqual(keys('on', 'review'), []);
});
