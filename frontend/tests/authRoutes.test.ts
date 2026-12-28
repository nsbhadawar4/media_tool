/**
 * Where each role lands after signing in, and what the proxy may infer from a cookie.
 *
 * None of this is an authorization boundary — the admin layout and the backend's
 * requireAdmin are — but a wrong answer here would send admins into the user app, users into
 * a bounce loop through /admin, or anyone off-site through a crafted `?from=`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { homePathForRole, isPublicPath, loginPathFor, postLoginPath, roleHintFromToken, showsSignInToSwitchAccount } from '../lib/auth/routes';
import { ADMIN_NAV_GROUPS, USER_NAV_GROUPS, isNavItemActive, liveNavItems } from '../components/admin/navItems';
import { CONTENT_TYPES } from '../components/admin/content/contentTypes';
import { adminCrumbs, userCrumbs } from '../lib/admin/breadcrumbs';

function fakeToken(payload: unknown): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

test('each role has its own home', () => {
  assert.equal(homePathForRole('admin'), '/admin/dashboard');
  assert.equal(homePathForRole('user'), '/dashboard');
  assert.equal(homePathForRole(null), '/dashboard', 'an unknown role gets the least privileged area');
});

test('signing in with no return path lands on the role home', () => {
  assert.equal(postLoginPath('admin', null), '/admin/dashboard');
  assert.equal(postLoginPath('user', null), '/dashboard');
});

test('a same-site return path is honoured', () => {
  assert.equal(postLoginPath('user', '/folders/abc'), '/folders/abc');
  assert.equal(postLoginPath('admin', '/admin/users'), '/admin/users');
});

test('an administrator always lands in the admin panel, never on the personal dashboard', () => {
  // The proxy records ?from=/dashboard when a signed-out visit to it is sent to sign in.
  assert.equal(postLoginPath('admin', '/dashboard'), '/admin/dashboard');
  assert.equal(postLoginPath('admin', '/folders/abc'), '/admin/dashboard');
  assert.equal(postLoginPath('admin', '/manage-storage'), '/admin/dashboard');
  assert.equal(postLoginPath('admin', '/admin/content/sections'), '/admin/content/sections');
});

test('a normal user is never sent into the admin panel', () => {
  assert.equal(postLoginPath('user', '/admin/dashboard'), '/dashboard');
  assert.equal(postLoginPath('user', '/admin'), '/dashboard');
});

test('an off-site return path is ignored', () => {
  for (const from of ['https://evil.example', '//evil.example', '/\\evil.example', 'dashboard']) {
    assert.equal(postLoginPath('user', from), '/dashboard', from);
  }
});

test('the role hint is read from the token payload', () => {
  assert.equal(roleHintFromToken(fakeToken({ sub: '1', role: 'admin' })), 'admin');
  assert.equal(roleHintFromToken(fakeToken({ sub: '1', role: 'user' })), 'user');
});

test('a missing, malformed or unexpected role yields no hint', () => {
  assert.equal(roleHintFromToken(undefined), null);
  assert.equal(roleHintFromToken('not-a-jwt'), null);
  assert.equal(roleHintFromToken('a.%%%.c'), null);
  assert.equal(roleHintFromToken(fakeToken({ sub: '1', role: 'super_admin' })), null);
  assert.equal(roleHintFromToken(fakeToken({ sub: '1' })), null);
});

test('only the public site and sign-in flow skip the session check', () => {
  for (const path of ['/', '/privacy', '/terms', '/contact', '/login', '/signup', '/forgot-password']) {
    assert.equal(isPublicPath(path), true, path);
  }
  for (const path of ['/dashboard', '/media', '/games/ludo', '/admin', '/admin/dashboard', '/profile', '/privacy/x', '/knowledge', '/knowledge/world-war-ii']) {
    assert.equal(isPublicPath(path), false, path);
  }
});

test('unfinished onboarding comes before any destination — but never for admins', () => {
  assert.equal(postLoginPath('user', null, true), '/onboarding');
  assert.equal(postLoginPath('user', '/media', true), '/onboarding', 'even with a return path');
  assert.equal(postLoginPath('admin', null, true), '/admin/dashboard', 'admins never onboard');
  assert.equal(postLoginPath('user', null, false), '/dashboard');
  assert.equal(isPublicPath('/onboarding'), false, 'onboarding needs a session check');
});

test('Manage Storage: signed out goes to sign-in and comes back; signed in passes through', async () => {
  const { NextRequest } = await import('next/server');
  const { proxy, config } = await import('../proxy');
  assert.ok(config.matcher.includes('/manage-storage/:path*'), 'the proxy runs on /manage-storage');

  const signedOut = proxy(new NextRequest('https://app.example.com/manage-storage'));
  assert.equal(signedOut.status, 307);
  const location = new URL(signedOut.headers.get('location')!);
  assert.equal(location.pathname, '/login');
  assert.equal(location.searchParams.get('from'), '/manage-storage');
  assert.equal(postLoginPath('user', location.searchParams.get('from')), '/manage-storage', 'and back again after signing in');

  const signedIn = proxy(new NextRequest('https://app.example.com/manage-storage', { headers: { cookie: 'mt_session=token' } }));
  assert.equal(signedIn.headers.get('location'), null);
  assert.equal(isPublicPath('/manage-storage'), false, 'never treated as public');
});

test('Knowledge Hub: signed out, the hub and its articles go to sign-in and come back', async () => {
  const { NextRequest } = await import('next/server');
  const { proxy, config } = await import('../proxy');
  assert.ok(config.matcher.includes('/knowledge/:path*'));
  for (const path of ['/knowledge', '/knowledge/world-war-ii']) {
    const location = new URL(proxy(new NextRequest(`https://app.example.com${path}`)).headers.get('location')!);
    assert.deepEqual([location.pathname, location.searchParams.get('from')], ['/login', path]);
    assert.equal(postLoginPath('user', path), path);
  }
});

test('the home page opens for everyone: visitors, signed-in users and administrators', async () => {
  const { NextRequest } = await import('next/server');
  const { proxy } = await import('../proxy');
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = (role: string) => `${b64({ alg: 'none' })}.${b64({ sub: '1', role })}.sig`;
  for (const cookie of [undefined, `mt_session=${token('user')}`, `mt_session=${token('admin')}`]) {
    const res = proxy(new NextRequest('https://app.example.com/', cookie ? { headers: { cookie } } : undefined));
    assert.equal(res.headers.get('location'), null, cookie ?? 'signed out');
  }
});

test('signed in, the home page header drops Login and Get Started (the account menu takes their place)', async () => {
  const { navItemsFor, navForViewer } = await import('../components/marketing/nav');
  const buttons = (v: 'visitor' | 'user' | 'admin') => navForViewer(navItemsFor(null), v).filter((l) => l.button).map((l) => l.href);
  assert.deepEqual(buttons('user'), []);
  assert.deepEqual(buttons('admin'), []);
  assert.ok(buttons('visitor').includes('/signup'), 'visitors still see Get Started');
});

test('signed in with a normal account, the admin sign-in form is reachable (to switch accounts)', () => {
  // A normal session must not bounce /admin/login back to /dashboard, or the administrator
  // account could never be signed in to without finding "sign out" first.
  assert.equal(showsSignInToSwitchAccount('/admin/login', 'user'), true);
  assert.equal(showsSignInToSwitchAccount('/admin/login', null), true, 'unreadable token: still allowed to sign in');
  assert.equal(showsSignInToSwitchAccount('/admin/login', 'admin'), false, 'already an admin: straight in');
  assert.equal(showsSignInToSwitchAccount('/login', 'user'), false, 'the public page is not the admin sign-in');
  assert.equal(showsSignInToSwitchAccount('/signup', 'user'), false);
});

test('the admin panel has its own sign-in page; the rest of the app uses the public one', async () => {
  const { NextRequest } = await import('next/server');
  const { proxy } = await import('../proxy');
  assert.equal(loginPathFor('/admin/users'), '/admin/login');
  assert.equal(loginPathFor('/dashboard'), '/login');
  assert.equal(isPublicPath('/admin/login'), true, 'the admin sign-in page needs no session check');

  const admin = new URL(proxy(new NextRequest('https://app.example.com/admin/users')).headers.get('location')!);
  assert.equal(admin.pathname, '/admin/login');
  assert.equal(admin.searchParams.get('from'), '/admin/users');
  const user = new URL(proxy(new NextRequest('https://app.example.com/media')).headers.get('location')!);
  assert.equal(user.pathname, '/login');

  // The admin sign-in page itself is never gated.
  assert.equal(proxy(new NextRequest('https://app.example.com/admin/login')).headers.get('location'), null);

  // Signed in: an admin skips both sign-in pages; a normal account skips /login but may open
  // /admin/login to switch accounts.
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const cookie = (role: string) => ({ headers: { cookie: `mt_session=${b64({ alg: 'none' })}.${b64({ sub: '1', role })}.sig` } });
  const at = (path: string, role: string) => proxy(new NextRequest(`https://app.example.com${path}`, cookie(role))).headers.get('location');
  assert.equal(new URL(at('/admin/login', 'admin')!).pathname, '/admin/dashboard');
  assert.equal(new URL(at('/login', 'admin')!).pathname, '/admin/dashboard');
  assert.equal(new URL(at('/login', 'user')!).pathname, '/dashboard');
  assert.equal(at('/admin/login', 'user'), null);
});

test('admin and user navigation stay separate; the admin panel links every management page', () => {
  const admin = liveNavItems(ADMIN_NAV_GROUPS).map((i) => i.href);
  const user = liveNavItems(USER_NAV_GROUPS).map((i) => i.href);
  for (const href of [
    '/admin/dashboard',
    '/admin/users',
    '/admin/activity',
    '/admin/reviews',
    '/admin/content',
    '/admin/courses',
    '/admin/pages',
    '/admin/content/subjects',
    '/admin/content/courses',
    '/admin/content/games',
    '/admin/content/kid-games',
    '/admin/content/dashboard',
    '/admin/content/navigation',
    '/admin/settings',
  ]) {
    assert.ok(admin.includes(href), href);
  }
  // Landing page sections are managed apart from page visibility: the content switcher links them.
  assert.ok(CONTENT_TYPES.some((t) => t.slug === 'sections'), 'the section manager stays reachable');
  // The one shared exception: Storage Management, whose pages are the library routes an administrator
  // uses for their own files (the user app's /manage-storage, /folders, /media, /documents — not /admin copies).
  const shared = ['/manage-storage', '/folders', '/media', '/documents'];
  assert.ok(admin.every((h) => h.startsWith('/admin/') || shared.includes(h)), 'no other user pages in the admin nav');
  assert.ok(user.every((h) => !h.startsWith('/admin')), 'no admin pages in the user nav');
  // Every content page lights exactly one entry: its own, or the content overview when it has none.
  const lit = (path: string) => liveNavItems(ADMIN_NAV_GROUPS).filter((i) => isNavItemActive(path, i.href, i.exact, i.except)).map((i) => i.label);
  assert.deepEqual(lit('/admin/content'), ['Content overview']);
  assert.deepEqual(lit('/admin/content/courses/new'), ['Lesson courses']);
  for (const t of CONTENT_TYPES) {
    const path = t.href ?? `/admin/content/${t.slug}`;
    const own = liveNavItems(ADMIN_NAV_GROUPS).find((i) => i.href === path)?.label;
    assert.deepEqual(lit(path), [own ?? 'Content overview'], path);
  }
  assert.deepEqual(lit('/admin/content/sections'), ['Content overview']);
  // Manage Courses lights up on its editor pages too.
  assert.equal(isNavItemActive('/admin/courses/new', '/admin/courses'), true);
  assert.equal(isNavItemActive('/admin/courses/3', '/admin/courses'), true);
});

test('admin breadcrumbs name every admin page, and only admin pages', () => {
  const labels = (p: string) => adminCrumbs(p).map((c) => c.label);
  assert.deepEqual(labels('/admin/dashboard'), ['Admin', 'Dashboard']);
  assert.deepEqual(labels('/admin/users/6a1b2c3d4e5f60718293a4b5'), ['Admin', 'Users', 'User details']);
  assert.deepEqual(labels('/admin/activity'), ['Admin', 'User activity']);
  assert.deepEqual(labels('/admin/content/sections'), ['Admin', 'Content', 'Landing page']);
  assert.deepEqual(labels('/admin/content/games'), ['Admin', 'Content', 'Games']);
  assert.deepEqual(labels('/admin/content/kid-games'), ['Admin', 'Content', 'Kid Games']);
  assert.deepEqual(labels('/admin/content/dashboard'), ['Admin', 'Content', 'User dashboard']);
  assert.deepEqual(labels('/admin/content/navigation'), ['Admin', 'Content', 'Navigation']);
  assert.deepEqual(labels('/admin/content/courses/new'), ['Admin', 'Content', 'Courses', 'New course']);
  assert.deepEqual(labels('/admin/content/courses/6a1b2c3d4e5f60718293a4b5'), ['Admin', 'Content', 'Courses', 'Edit course']);
  assert.deepEqual(adminCrumbs('/admin/content/classes').map((c) => c.href), ['/admin/dashboard', '/admin/content', '/admin/content/classes']);
  assert.deepEqual(labels('/admin/courses'), ['Admin', 'Manage Courses']);
  assert.deepEqual(labels('/admin/courses/new'), ['Admin', 'Manage Courses', 'Create Class']);
  assert.deepEqual(labels('/admin/courses/generate'), ['Admin', 'Manage Courses', 'Generate Curriculum']);
  assert.deepEqual(labels('/admin/courses/6'), ['Admin', 'Manage Courses', 'Edit Class']);
  assert.deepEqual(labels('/admin/courses/6/generate'), ['Admin', 'Manage Courses', 'Class 6', 'Generate Curriculum']);
  assert.deepEqual(labels('/admin/courses/6/preview'), ['Admin', 'Manage Courses', 'Class 6', 'Preview']);
  assert.deepEqual(labels('/admin/courses/6/hindi'), ['Admin', 'Manage Courses', 'Class 6', 'Edit Course']);
  assert.deepEqual(adminCrumbs('/dashboard'), []);
  assert.deepEqual(adminCrumbs('/administrator'), []);
});

test('user breadcrumbs follow the library, never the admin panel', () => {
  const labels = (p: string) => userCrumbs(p).map((c) => c.label);
  assert.deepEqual(labels('/dashboard'), ['Library', 'Dashboard']);
  assert.deepEqual(labels('/media'), ['Library', 'Media']);
  assert.deepEqual(labels('/manage-storage'), ['Library', 'Storage']);
  assert.deepEqual(labels('/folders/6a1b2c3d4e5f60718293a4b5'), ['Library', 'Folders', 'Folder']);
  assert.deepEqual(labels('/games/memory-match'), ['Library', 'Games', 'Memory Match']);
  assert.deepEqual(labels('/kid-games/class-1/math'), ['Library', 'Kid Games', 'Class 1', 'Mathematics']);
  assert.deepEqual(labels('/kid-games/class-1/math/c1-math-quiz'), ['Library', 'Kid Games', 'Class 1', 'Mathematics', 'Game']);
  assert.deepEqual(labels('/courses/counting-to-20'), ['Library', 'Courses', 'Counting To 20']);
  assert.deepEqual(userCrumbs('/admin/dashboard'), [], 'no library trail inside the admin panel');
  assert.deepEqual(userCrumbs('/'), []);
});
