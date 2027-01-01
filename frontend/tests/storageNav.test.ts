/**
 * Storage: Storage (overview), Folders, Media and Documents are a sidebar section of their own — for
 * users and administrators (the same shared library routes) — and the public website never links to
 * private storage pages.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ADMIN_NAV_GROUPS, USER_NAV_GROUPS, isNavItemActive, liveNavItems, openNavGroups } from '../components/admin/navItems';

const storageItems = [['Storage', '/manage-storage'], ['Folders', '/folders'], ['Media', '/media'], ['Documents', '/documents']];
const STORAGE_HREFS = storageItems.map(([, h]) => h!);
const storage = (groups: typeof USER_NAV_GROUPS) => groups.find((g) => g.label === 'Storage')!;

test('both sidebars: one Storage section with its four pages, listed nowhere else', () => {
  for (const groups of [USER_NAV_GROUPS, ADMIN_NAV_GROUPS]) {
    assert.deepEqual(storage(groups).items.map((i) => [i.label, i.href]), storageItems);
    assert.ok(storage(groups).items.every((i) => !i.planned));
    const all = groups.flatMap((g) => g.items);
    for (const [label, href] of storageItems) assert.equal(all.filter((i) => i.label === label || i.href === href).length, 1, label);
    assert.ok(!all.some((i) => i.label === 'Storage Management'), 'no parent entry');
  }
  assert.equal(storage(USER_NAV_GROUPS), storage(ADMIN_NAV_GROUPS), 'one definition for both');
});

test('section order, and the tab bar follows it', () => {
  assert.deepEqual(USER_NAV_GROUPS.map((g) => g.label), ['Library', 'Storage', 'Smart Calculation', 'Courses', 'Games', 'Knowledge Hub', 'Learning', 'Account']);
  assert.deepEqual(ADMIN_NAV_GROUPS.map((g) => g.label).slice(0, 4), ['Overview', 'Manage', 'Content management', 'Storage']);
  assert.deepEqual(liveNavItems(USER_NAV_GROUPS).map((i) => i.href).slice(0, 5), ['/dashboard', ...STORAGE_HREFS]);
  // The storage pages do not depend on any website section switch.
  assert.deepEqual(storage(openNavGroups(USER_NAV_GROUPS, () => false)).items.map((i) => i.href), STORAGE_HREFS);
});

test('each storage page, and anything below it, lights only its own entry', () => {
  for (const groups of [USER_NAV_GROUPS, ADMIN_NAV_GROUPS]) {
    const lit = (p: string) => liveNavItems(groups).filter((i) => isNavItemActive(p, i.href, i.exact, i.except)).map((i) => i.href);
    for (const h of STORAGE_HREFS) for (const p of [h, `${h}/x`]) assert.deepEqual(lit(p), [h], p);
    for (const p of ['/mediax', '/foldersx', '/manage-storagex', '/trash']) assert.deepEqual(lit(p), [], p);
  }
});

test('the public website carries no private storage navigation', () => {
  const dir = join(process.cwd(), 'frontend', 'components', 'marketing');
  for (const file of readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f))) {
    const src = readFileSync(join(dir, file), 'utf8');
    assert.ok(!/['"`]\/(media|documents|manage-storage|folders|storage)\b/.test(src), `${file} must not link to private storage pages`);
    assert.ok(!/Storage Management/.test(src), `${file} must not mention Storage Management`);
  }
});
