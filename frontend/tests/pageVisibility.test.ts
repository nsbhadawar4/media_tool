/**
 * Manage Pages on the frontend: every user page is registered and gated on the server, and the menus
 * follow the visibility the server reports.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { USER_PAGES } from '../../backend/src/content/userPages';
import { ADMIN_NAV_GROUPS, USER_NAV_GROUPS, liveNavItems, openNavGroups } from '../components/admin/navItems';
import { ALL_PAGES_OPEN, WIDGET_PAGE, isPathOpen } from '../lib/navigation/pageAccess';
import { adminCrumbs } from '../lib/admin/breadcrumbs';

const app = join(__dirname, '..', 'app');
const routes = USER_PAGES.map((p) => p.route);
const menu = (...hidden: string[]) => openNavGroups(USER_NAV_GROUPS, () => true, (href) => isPathOpen({ hidden, home: '/dashboard' }, href));
const hrefs = (...hidden: string[]) => liveNavItems(menu(...hidden)).map((i) => i.href);

test('every signed-in page of the app is registered, and every registered page exists', () => {
  const dir = join(app, '(protected)');
  const folders = readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory()).map((f) => `/${f}`);
  assert.deepEqual(folders.filter((f) => !routes.includes(f)), [], 'add new pages to backend/src/content/userPages.ts');
  for (const route of routes) assert.ok(existsSync(join(dir, route, 'page.tsx')) || existsSync(join(app, route, 'page.tsx')), route);
  assert.ok(routes.every((r) => !r.startsWith('/admin')), 'admin pages are never managed here');
  // A menu entry is a registered page, or a part of one (Smart Calculation's lists): that page's switch closes it too.
  for (const { href } of liveNavItems(USER_NAV_GROUPS)) assert.ok(routes.some((r) => r === href || (r !== '/' && href.startsWith(`${r}/`))), `${href} is in the menu but not registered`);
  assert.ok(!hrefs('/calculations').some((h) => h.startsWith('/calculations')), 'one switch for all of Smart Calculation');
});

test('every registered page is gated on the server with its own address', () => {
  // The landing page has no layout of its own (the root layout is everyone's): the page asks, first thing.
  const home = readFileSync(join(app, 'page.tsx'), 'utf8');
  assert.match(home, /function HomePage\(\) \{\s+await enforcePage\('\/'\);/);
  for (const { route, isPublic } of USER_PAGES.filter((p) => p.route !== '/')) {
    const layout = readFileSync(join(app, isPublic ? '' : '(protected)', route, 'layout.tsx'), 'utf8');
    assert.ok(layout.includes(`<PageGate route="${route}">`), route);
    assert.ok(!/^['"]use client/.test(layout), `${route}: the gate must run on the server`);
  }
});

test('a hidden page closes with everything below it, and nothing that merely starts alike', () => {
  const access = { hidden: ['/games'], home: '/dashboard' };
  for (const p of ['/games', '/games/ludo', '/games?x=1', '/games#top']) assert.equal(isPathOpen(access, p), false, p);
  for (const p of ['/gamesroom', '/kid-games', '/dashboard', '/admin/content/games']) assert.equal(isPathOpen(access, p), true, p);
  assert.equal(isPathOpen(ALL_PAGES_OPEN, '/games'), true);
  // The landing page's address starts every other one: hiding it closes only itself and its sections.
  const noLanding = { hidden: ['/'], home: '/login' };
  for (const p of ['/', '/#features', '/?x=1']) assert.equal(isPathOpen(noLanding, p), false, p);
  for (const p of ['/login', '/signup', '/dashboard', '/contact']) assert.equal(isPathOpen(noLanding, p), true, p);
});

test('menu: hidden pages leave, come back in the same place, and take nothing else with them', () => {
  const all = hrefs();
  assert.deepEqual(hrefs('/games', '/kid-games'), all.filter((h) => h !== '/games' && h !== '/kid-games'));
  assert.deepEqual(hrefs(), all);
  const storage = (...hidden: string[]) => menu(...hidden).find((g) => g.label === 'Storage')?.items.map((i) => i.href);
  assert.deepEqual(storage('/manage-storage'), ['/folders', '/media', '/documents'], 'the section keeps its open pages');
  assert.equal(storage('/manage-storage', '/folders', '/media', '/documents'), undefined);
  assert.ok(!menu('/profile', '/settings').some((g) => g.label === 'Account'), 'no empty heading');
  for (const page of Object.values(WIDGET_PAGE)) assert.ok(routes.includes(page), page);
});

test('admin menu: Manage Pages in place of Landing page', () => {
  const items = ADMIN_NAV_GROUPS.flatMap((g) => g.items);
  assert.equal(items.find((i) => i.label === 'Manage Pages')?.href, '/admin/pages');
  assert.ok(!items.some((i) => i.label === 'Landing page'));
  assert.deepEqual(adminCrumbs('/admin/pages').map((c) => c.label), ['Admin', 'Manage Pages']);
});
