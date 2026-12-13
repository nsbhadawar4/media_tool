import Link from 'next/link';
import { cookies } from 'next/headers';
import { ArrowUp, ArrowUpRight, Info, Lock, MonitorSmartphone, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/Logo';
import { cn } from '@/utils/cn';
import { ADMIN_HOME_PATH, LOGIN_PATH, USER_HOME_PATH, roleHintFromToken } from '@/lib/auth/routes';
import { MarketingHeader } from './MarketingHeader';
import { getServerCatalog } from '@/lib/server/contentCatalog';
import { getServerAppearance } from '@/lib/server/appearance';
import { policyBootScript } from '@/lib/theme/policy';
import { LEGAL_LINKS, linksFor, navForViewer, navItemsFor, withLandingSections, type MarketingLink, type Viewer } from './nav';
import { homeBlocks, isOnLanding, isSectionOn } from '@/lib/content/sections';
import { resolveCatalog } from '@/lib/content/catalog';
import type { PublicCatalog } from '@/lib/api/content';

const SESSION_COOKIE_NAME = process.env.NEXT_PUBLIC_SESSION_COOKIE_NAME ?? 'mt_session';

/**
 * The footer's Account links for who is looking. Only a display choice, read from the session
 * cookie without verifying it (as proxy.ts does): every one of these pages checks the session
 * itself, so a stale cookie at most shows a link that leads to the sign-in page.
 *  - signed out: sign in or sign up (password recovery is reached from the sign-in page);
 *  - a user: their app and password reset (private storage pages are reached from inside the app,
 *    never from the public site);
 *  - an administrator: the admin panel only — no user-only links.
 */
const ACCOUNT_LINKS: Record<Viewer, ReadonlyArray<{ href: string; label: string }>> = {
  visitor: [
    { href: LOGIN_PATH, label: 'Login' },
    { href: '/signup', label: 'Get Started' },
  ],
  user: [
    { href: USER_HOME_PATH, label: 'Dashboard' },
    { href: '/forgot-password', label: 'Reset Password' },
  ],
  admin: [{ href: ADMIN_HOME_PATH, label: 'Admin dashboard' }],
};

export async function currentViewer(): Promise<Viewer> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return 'visitor';
  return roleHintFromToken(token) === 'admin' ? 'admin' : 'user';
}


const FOOTER_LINK = 'text-[15px] text-foreground-soft transition hover:text-foreground';

function FooterColumn({ title, label, links }: { title: string; label: string; links: ReadonlyArray<{ href: string; label: string }> }) {
  return (
    <nav aria-label={label}>
      <p className="text-lg font-semibold text-foreground">{title}</p>
      <ul className="mt-5 space-y-3.5">
        {links.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className={FOOTER_LINK}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * A full-width dark green band in both themes (the brand's own surface), content kept to max-w-7xl:
 * brand and tagline over a green wave, three link columns, then the illustration behind a divider,
 * and a darker bar with the copyright and legal links.
 */
function MarketingFooter({ nav, legal, viewer }: { nav: readonly MarketingLink[]; legal: typeof LEGAL_LINKS; viewer: Viewer }) {
  return (
    <footer className="mt-5 sm:mt-6 lg:mt-8">
      <div className="mk-panel-band relative overflow-hidden">
        <div className="relative">
        {/* The green wave across the lower left of the main area. */}
        <svg aria-hidden viewBox="0 0 600 200" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 left-0 h-28 w-[80%] sm:h-40 sm:w-1/2">
          <defs>
            <linearGradient id="ft-wave" x1="0" y1="0" x2="1" y2="0">
              {/* Colours overridable per page (the home page's gold theme); green otherwise. */}
              <stop offset="0" style={{ stopColor: 'var(--ft-wave-1, #22c55e)' }} stopOpacity="0.55" />
              <stop offset="0.6" style={{ stopColor: 'var(--ft-wave-2, #16a34a)' }} stopOpacity="0.18" />
              <stop offset="1" style={{ stopColor: 'var(--ft-wave-2, #16a34a)' }} stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ft-wave-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style={{ stopColor: 'var(--ft-wave-line, #4ade80)' }} stopOpacity="0.9" />
              <stop offset="1" style={{ stopColor: 'var(--ft-wave-line, #4ade80)' }} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 90 C 150 110, 260 200, 600 190 L600 200 L0 200 Z" fill="url(#ft-wave)" />
          <path d="M0 90 C 150 110, 260 200, 600 190" stroke="url(#ft-wave-line)" strokeWidth="3" fill="none" />
        </svg>

        <div className="relative mx-auto grid max-w-7xl grid-cols-3 gap-x-4 gap-y-10 px-6 pb-24 pt-14 sm:px-10 md:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] md:gap-10 md:pb-28 md:pt-20 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,0.8fr))] lg:gap-8">
          <div className="col-span-3 md:col-span-1">
            <Link href="/" className="flex w-fit items-center gap-3" aria-label="media_tool home">
              <Logo className="h-10 w-10" />
              <span className="text-2xl font-bold tracking-tight text-foreground">media_tool</span>
            </Link>
            <p className="mt-6 max-w-sm text-base leading-relaxed text-foreground-soft">
              Your photos, videos, documents and games — organised in one private place.
            </p>
          </div>

          <FooterColumn title="Product" label="Footer: product" links={nav.filter((item) => item.key !== 'home')} />
          <FooterColumn title="Account" label="Footer: account" links={ACCOUNT_LINKS[viewer]} />
          <FooterColumn title="Company" label="Footer: legal" links={legal} />

        </div>
        </div>

        <div className="mk-panel-deep relative">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-6 py-7 text-sm text-foreground-soft sm:flex-row sm:px-10">
          <p>© {new Date().getFullYear()} media_tool. All rights reserved.</p>
          <ul className="flex items-center divide-x divide-border">
            {legal.map((item) => (
              <li key={item.href} className="px-4 first:pl-0 last:pr-0">
                <Link href={item.href} className="transition hover:text-foreground">{item.label}</Link>
              </li>
            ))}
          </ul>
        </div>
        </div>
      </div>
    </footer>
  );
}

const HOME_FOOTER_TRUST = [
  { icon: Lock, label: 'Private by default' },
  { icon: MonitorSmartphone, label: 'Works in any browser' },
  { icon: Sparkles, label: 'Free plan, no card' },
] as const;

function HomeFooterColumn({ title, label, links }: { title: string; label: string; links: ReadonlyArray<{ href: string; label: string }> }) {
  return (
    <nav aria-label={label}>
      <p className="mk-hf-label text-xs font-bold uppercase tracking-[0.2em]">{title}</p>
      <ul className="mt-5 space-y-3">
        {links.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="mk-hf-link group inline-flex items-center gap-1.5 text-[15px] font-medium">
              {item.label}
              <ArrowUpRight aria-hidden className="h-3.5 w-3.5 -translate-x-1 opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The home page's own footer, in its light theme: a gradient rule on top, the brand with what it
 * promises, three link columns, a large faint wordmark, and a bar with the copyright, the legal
 * links and a way back to the top.
 */
function HomeFooter({ nav, legal, viewer }: { nav: readonly MarketingLink[]; legal: typeof LEGAL_LINKS; viewer: Viewer }) {
  return (
    <footer className="mk-hf relative overflow-hidden">
      <div aria-hidden className="mk-hf-rule h-1 w-full" />
      <div className="relative mx-auto max-w-7xl px-4 pt-14 sm:px-6 sm:pt-16 lg:px-8">
        <div className="grid gap-12 md:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)] md:gap-10">
          <div>
            <Link href="/" className="flex w-fit items-center gap-3" aria-label="media_tool home">
              <Logo className="h-11 w-11" />
              <span className="text-2xl font-extrabold tracking-tight text-[#111417]">media_tool</span>
            </Link>
            <p className="mt-5 max-w-sm text-base leading-relaxed text-[#3b4146]">
              Your photos, videos, documents and games — organised in one private place.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {HOME_FOOTER_TRUST.map(({ icon: Icon, label }) => (
                <li key={label} className="mk-hf-chip inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-semibold">
                  <Icon aria-hidden className="h-4 w-4" strokeWidth={2.2} />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
            <HomeFooterColumn title="Product" label="Footer: product" links={nav.filter((item) => item.key !== 'home')} />
            <HomeFooterColumn title="Account" label="Footer: account" links={ACCOUNT_LINKS[viewer]} />
            <HomeFooterColumn title="Company" label="Footer: legal" links={legal} />
          </div>
        </div>

        {/* The name, large and faint, as the footer's backdrop. */}
        <p aria-hidden className="mk-hf-mark pointer-events-none mt-12 select-none text-center font-extrabold leading-[0.8] tracking-[-0.04em]">
          media_tool
        </p>
      </div>

      <div className="mk-hf-bar relative">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 text-sm sm:flex-row sm:px-6 lg:px-8">
          <p className="text-[#3b4146]">© {new Date().getFullYear()} media_tool. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <ul className="flex items-center gap-5">
              {legal.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="mk-hf-link font-medium">{item.label}</Link>
                </li>
              ))}
            </ul>
            <a href="#home" aria-label="Back to top" className="mk-hf-top flex h-10 w-10 items-center justify-center rounded-full">
              <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

/**
 * Which of the header's scroll targets the home page renders, so Games and Kid Games scroll there
 * (and only there). Mirrors app/page.tsx: the Games block needs its landing switch and games to
 * show; Kid Games points at the "Learn by Class" cards, shown while that section and the Kid Games
 * feature are on.
 */
function landingSections(raw: PublicCatalog | null): Set<string> {
  const catalog = resolveCatalog(raw);
  const present = new Set<string>();
  if (isOnLanding(raw, 'games') && catalog.landingArcadeGames.length > 0) present.add('games');
  if (isSectionOn(raw, 'kid-games') && homeBlocks(raw).some((b) => b.key === 'classes') && catalog.classViews.length > 0) present.add('kid-games');
  return present;
}

/** The copyright and legal links alone, while the Footer section is off. */
function LegalLine({ legal }: { legal: typeof LEGAL_LINKS }) {
  return (
    <footer className="border-t border-border px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 text-xs text-subtle sm:flex-row">
        <p>© {new Date().getFullYear()} media_tool. All rights reserved.</p>
        <ul className="flex items-center gap-5">
          {legal.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="transition hover:text-foreground">{item.label}</Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}

/**
 * Frame for every public page: header, content, footer. `mk-root` turns on smooth in-page
 * scrolling (see globals.css) for these pages only, leaving the app's own scrolling alone.
 *
 * Links to sections an administrator switched off are left out (/admin/content/sections), so a
 * page rendering this must be dynamic — see getServerCatalog.
 */
export async function MarketingShell({
  children,
  variant,
  className,
}: {
  children: ReactNode;
  /**
   * A page's own theme, as a class on the root (`mk-home`, `mk-contact`): `home` is the home page's
   * golden light theme (globals.css, .mk-home), `contact` the Contact page's dark cyan one
   * (app/contact/contact.css). Without it, the site's usual theme.
   */
  variant?: 'home' | 'contact';
  /** Extra classes for the root, e.g. a page's own font variable. */
  className?: string;
}) {
  const [catalog, appearance] = await Promise.all([getServerCatalog(), getServerAppearance()]);
  const viewer = await currentViewer();
  // Switched-off sections lose their links; Games and Kid Games point where this viewer can go.
  const items = navForViewer(withLandingSections(linksFor(navItemsFor(catalog), catalog), landingSections(catalog)), viewer);
  const nav = items.filter((item) => !item.button);
  const buttons = items.filter((item) => item.button);
  return (
    <div className={cn('mk-root relative min-h-screen overflow-x-clip bg-background', variant && `mk-${variant}`, className)}>
      {/* The site's appearance setting, applied before the content below paints (the root
          layout's script only knows the last setting this browser saw). */}
      {/* As markup inside a hidden element, not a React <script>: the browser runs it while parsing
          the server's HTML (before this content paints), and React never re-creates a script on the
          client — which it would warn about, since such a script would not run there. */}
      {appearance && <div hidden suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `<script>${policyBootScript(appearance)}</script>` }} />}
      <MarketingHeader nav={nav} buttons={buttons} />
      <main id="main-content">{children}</main>
      {/* The Footer section switch (/admin/content/sections) drops the link columns only:
          Privacy and Terms must stay reachable from every public page. */}
      {isSectionOn(catalog, 'footer') ? (
        variant === 'home' ? (
          <HomeFooter nav={nav} legal={linksFor(LEGAL_LINKS, catalog)} viewer={viewer} />
        ) : (
          <MarketingFooter nav={nav} legal={linksFor(LEGAL_LINKS, catalog)} viewer={viewer} />
        )
      ) : (
        <LegalLine legal={linksFor(LEGAL_LINKS, catalog)} />
      )}
    </div>
  );
}

/** A simple prose page inside the marketing shell, for Privacy, Terms and Contact. */
export function LegalPage({
  eyebrow,
  title,
  updated,
  informational = false,
  children,
}: {
  eyebrow: string;
  title: string;
  updated?: string;
  /** Shows the "general information, not legal advice" notice (Privacy and Terms). */
  informational?: boolean;
  children: ReactNode;
}) {
  return (
    <MarketingShell>
      <article className="px-4 pb-24 pt-14 sm:px-6 sm:pt-20 lg:px-8">
        <div className="mx-auto max-w-3xl">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-accent-2">{eyebrow}</p>
          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">{title}</h1>
          {updated && <p className="mt-3 text-sm text-subtle">Last updated {updated}</p>}
          {informational && (
            <p
              role="note"
              className="mt-6 flex items-start gap-2.5 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                This page is general information about how media_tool works and how it handles your data. It is not legal
                advice.
              </span>
            </p>
          )}
          <div className="mk-prose mt-10">{children}</div>
        </div>
      </article>
    </MarketingShell>
  );
}
