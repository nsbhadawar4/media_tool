'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { cn } from '@/utils/cn';
import type { MarketingLink } from './nav';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { AccountMenu } from '@/components/auth/AccountMenu';
import { LogoutPromptProvider } from '@/components/auth/LogoutPrompt';
import { useAuth } from '@/lib/auth/AuthContext';
import { LOGIN_PATH } from '@/lib/auth/routes';

/**
 * The account menu on the public site. The auth context skips its session check on public pages,
 * so this asks once itself. A cookie the server no longer accepts (or a sign-out from this very
 * menu) leaves no account to show: Login takes its place, as for any visitor.
 */
function SiteAccount() {
  const { user, refresh } = useAuth();
  const [hasAnswer, setHasAnswer] = useState(Boolean(user));

  useEffect(() => {
    if (user) return;
    let live = true;
    void refresh().finally(() => live && setHasAnswer(true));
    return () => {
      live = false;
    };
    // Once, on arrival: a sign-out later must not set off another check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (user) return <AccountMenu place="site" />;
  if (!hasAnswer) return <span aria-hidden className="h-10 w-10 animate-pulse rounded-full bg-surface-hover sm:w-36" />;
  return (
    <Link href={LOGIN_PATH} className="btn-primary inline-flex items-center whitespace-nowrap rounded-xl px-4 py-2 text-[13px] font-semibold text-accent-foreground">
      Login
    </Link>
  );
}

/**
 * The public site's header: sticky, solid once the page has scrolled, with a full-screen
 * menu below `lg`. `nav` holds only the sections that are switched on, with Games and Kid Games
 * pointing where this viewer can go (MarketingShell, navForViewer).
 */
export function MarketingHeader({
  nav,
  buttons,
  signedIn = false,
}: {
  nav: readonly MarketingLink[];
  buttons: readonly MarketingLink[];
  /** A session cookie is present (MarketingShell): the account menu replaces Login and Get Started. */
  signedIn?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Escape closes the menu, and the page behind it doesn't scroll while it is open.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsOpen(false);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  /**
   * Opening (or refreshing) a page at /#section. The browser jumps there as soon as the HTML is
   * in, but blocks that load afterwards — the reviews — grow above the later sections and push
   * them down, so it lands short. Keep the target aligned while the page settles, and stop the
   * moment the visitor scrolls, taps or types themselves.
   */
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    // 'instant': the page's smooth scrolling is for clicks, not for arriving at an address.
    const align = () => target.scrollIntoView({ behavior: 'instant', block: 'start' });
    align();
    const observer = new ResizeObserver(align);
    observer.observe(document.getElementById('main-content') ?? document.body);
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    const stop = () => {
      observer.disconnect();
      events.forEach((e) => window.removeEventListener(e, stop));
    };
    events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    const timer = window.setTimeout(stop, 3000);
    return () => {
      window.clearTimeout(timer);
      stop();
    };
  }, []);

  // The section in view lights up its link. Only on the home page, where the sections are; each
  // link names its section (`anchor`: home, features, games, kid-games, faq).
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (window.location.pathname !== '/') return;
    const ids = nav.map((item) => item.anchor).filter((id): id is string => Boolean(id));
    const targets = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    if (targets.length === 0) return;
    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
        // The first section (in page order) that is meaningfully on screen.
        const current = targets.find((t) => (visible.get(t.id) ?? 0) > 0);
        setActive(current ? current.id : null);
      },
      // A band across the upper middle of the screen, under the header.
      { rootMargin: '-30% 0px -55% 0px', threshold: [0, 0.01] },
    );
    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
  }, [nav]);
  const isActive = (item: MarketingLink) => active !== null && item.anchor === active;

  /**
   * The sliding indicator behind the current link. Moved by writing its style directly (no
   * state, so no extra render), from the link's own box — it follows resizes and font loading.
   */
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const navEl = navRef.current;
    const indicator = indicatorRef.current;
    if (!navEl || !indicator) return;
    const place = () => {
      const link = active ? navEl.querySelector<HTMLElement>(`a[data-anchor="${active}"]`) : null;
      if (!link) {
        indicator.style.opacity = '0';
        return;
      }
      indicator.style.opacity = '1';
      indicator.style.width = `${link.offsetWidth}px`;
      indicator.style.transform = `translateX(${link.offsetLeft}px)`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(navEl);
    return () => observer.disconnect();
  }, [active]);

  const close = () => setIsOpen(false);

  /**
   * Home (and the logo) on the home page itself: back to the top, smoothly (the page's own
   * scroll-behavior, so reduced motion is respected), with a clean "/" in the address bar and a
   * history entry like any other in-page link. Anywhere else it is an ordinary link to "/".
   */
  const pathname = usePathname();
  const toTop = (e: MouseEvent<HTMLAnchorElement>) => {
    close();
    if (pathname !== '/' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (window.location.hash) window.history.pushState(null, '', '/');
    window.scrollTo({ top: 0 });
  };
  const onNavClick = (item: MarketingLink) => (e: MouseEvent<HTMLAnchorElement>) => (item.key === 'home' ? toTop(e) : close());

  return (
    <header
      className={cn(
        'mk-safe-top sticky top-0 z-50 border-b transition-[background-color,border-color,box-shadow] duration-300',
        // Solid once the page moves (or the menu is open): any transparency let the headline
        // and images scrolling underneath show through and read as content over the header.
        // No backdrop-filter either — it would make the header the containing block of the
        // full-screen mobile menu below, which is position: fixed.
        isScrolled || isOpen
          ? 'border-border bg-background shadow-(--mk-header-shadow)'
          : 'border-transparent bg-transparent',
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" onClick={toTop} className="group flex shrink-0 items-center gap-2.5" aria-label="media_tool home">
          <Logo className="h-8 w-8 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105" />
          <span className="text-[15px] font-semibold tracking-tight text-foreground">media_tool</span>
        </Link>

        <nav ref={navRef} aria-label="Main" className="mk-nav relative hidden items-center gap-0.5 rounded-full p-1 lg:flex">
          <span ref={indicatorRef} aria-hidden className="mk-nav-indicator pointer-events-none absolute left-0 top-1 h-[calc(100%-0.5rem)] rounded-full opacity-0" />
          {nav.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              data-anchor={item.anchor}
              onClick={onNavClick(item)}
              aria-current={isActive(item) ? 'location' : undefined}
              className={cn(
                'relative rounded-full px-3.5 py-1.5 text-[13px] font-medium text-foreground-soft transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                isActive(item) && 'text-foreground',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {/* Light / dark — hidden when the administrator allows one theme only. */}
          <ThemeToggle className="h-10 w-10" />
          {/* Signed in (user or administrator): the same account menu as the app's top bar. */}
          {signedIn && (
            <LogoutPromptProvider>
              <SiteAccount />
            </LogoutPromptProvider>
          )}
          {/* Login and Get Started, as administrators switched, ordered and labelled them. */}
          {buttons.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className={
                item.key === 'get-started'
                  ? 'btn-primary mk-sheen hidden items-center whitespace-nowrap rounded-xl px-4 py-2 text-[13px] font-semibold text-accent-foreground sm:inline-flex'
                  : 'hidden whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-medium text-foreground-soft transition-colors hover:text-foreground sm:inline-flex'
              }
            >
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setIsOpen((open) => !open)}
            aria-expanded={isOpen}
            aria-controls="mk-mobile-menu"
            aria-label={isOpen ? 'Close menu' : 'Open menu'}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface/60 text-foreground transition hover:bg-surface-hover lg:hidden"
          >
            {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {isOpen && (
        // The whole screen below the header, on a solid background: no page content shows
        // around or behind the open menu. Scrolls on its own if a short screen needs it.
        <div
          id="mk-mobile-menu"
          className="animate-fade-in fixed inset-x-0 bottom-0 top-[calc(4rem+1px+env(safe-area-inset-top,0px))] z-50 overflow-y-auto overscroll-contain border-t border-border bg-background lg:hidden"
        >
          <nav aria-label="Mobile" className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:px-6">
            {nav.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                onClick={onNavClick(item)}
                aria-current={isActive(item) ? 'location' : undefined}
                className={cn(
                  'flex items-center gap-2 rounded-xl px-3 py-3 text-[15px] font-medium text-foreground-soft transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                  isActive(item) && 'bg-accent/10 text-foreground',
                )}
              >
                {item.label}
              </Link>
            ))}
            {buttons.length > 0 && (
              <div className={cn('mt-3 grid gap-2 border-t border-border pt-4', buttons.length > 1 && 'grid-cols-2')}>
                {buttons.map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={close}
                    className={
                      item.key === 'get-started'
                        ? 'btn-primary inline-flex items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold text-accent-foreground'
                        : 'inline-flex items-center justify-center rounded-xl border border-border bg-surface px-4 py-3 text-sm font-semibold text-foreground'
                    }
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
