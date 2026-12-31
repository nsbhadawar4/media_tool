/**
 * Age-based access on the frontend: the age field's rules, the setup step, and menus and dashboard blocks
 * that follow what the server says is closed. The server decides; nothing here grants anything.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { USER_PAGES } from '../../backend/src/content/userPages';
import { MAX_AGE as SERVER_MAX, MIN_AGE as SERVER_MIN } from '../../backend/src/utils/audience';
import { USER_NAV_GROUPS, openNavGroups } from '../components/admin/navItems';
import { MAX_AGE, MIN_AGE, ageDigits, ageProblem } from '../lib/auth/age';
import { needsSetup } from '../lib/auth/routes';
import { WIDGET_PAGE, isPathOpen } from '../lib/navigation/pageAccess';

const minorAccess = { hidden: USER_PAGES.filter((p) => p.audience === 'adult').map((p) => p.route), home: '/dashboard' };
const labels = (hidden: string[]) => openNavGroups(USER_NAV_GROUPS, () => true, (href) => isPathOpen({ hidden, home: '/' }, href)).map((g) => [g.label, g.items.map((i) => i.label)]);

test('age field: digits only, required, 1 to 120 — the same limits as the server', () => {
  assert.deepEqual([MIN_AGE, MAX_AGE], [SERVER_MIN, SERVER_MAX]);
  assert.deepEqual(['1e5', '-7', '1.5', 'abc', '1234'].map(ageDigits), ['15', '7', '15', '', '123']);
  for (const ok of ['1', '17', '18', '120']) assert.equal(ageProblem(ok), null, ok);
  for (const bad of ['', ' ', '0', '121', '999', 'x']) assert.ok(ageProblem(bad), bad);
});

test('setup comes first for an account with no age, new or old', () => {
  assert.equal(needsSetup({ onboardingRequired: false, ageRequired: true }), true);
  assert.equal(needsSetup({ onboardingRequired: true, ageRequired: false }), true);
  assert.equal(needsSetup({ onboardingRequired: false, ageRequired: false }), false);
});

test('menu: a minor sees education only, an adult everything', () => {
  assert.deepEqual(labels(minorAccess.hidden), [['Library', ['Dashboard']], ['Courses', ['Courses']], ['Games', ['Games']], ['Learning', ['Classes', 'Kid Games']], ['Account', ['Profile', 'Settings']]]);
  assert.deepEqual(labels([]), [['Library', ['Dashboard']], ['Storage', ['Storage', 'Folders', 'Media', 'Documents']], ['Courses', ['Courses']], ['Games', ['Games']], ['Knowledge Hub', ['Knowledge Hub']], ['Learning', ['Classes', 'Kid Games']], ['Account', ['Profile', 'Settings']]]);
});

test('dashboard: every storage and activity block belongs to an adult page', () => {
  for (const key of ['stats', 'storage', 'recent-files', 'recent-folders', 'recent-activity']) assert.equal(isPathOpen(minorAccess, WIDGET_PAGE[key]!), false, key);
  for (const key of ['learning', 'classes', 'games', 'kid-games']) assert.equal(isPathOpen(minorAccess, WIDGET_PAGE[key]!), true, key);
});

test('both signup forms ask for the age through the shared field', () => {
  const form = readFileSync(join(__dirname, '..', 'components', 'auth', 'SignupForm.tsx'), 'utf8');
  assert.equal(form.match(/<AgeField/g)?.length, 2);
});
