'use client';

import { useCallback, useEffect, useRef } from 'react';
import { setNavigationGuard } from '@/lib/navigation/progress';

/**
 * While `active` (a game is being played), every way off the page asks first:
 *
 * - in-app links anywhere (sidebar, header, breadcrumbs, cards);
 * - programmatic navigation through `useNavigationRouter().push` (the account menu, buttons);
 * - the browser's Back button;
 * - reload / tab close (the browser's own fixed "Leave site?" prompt).
 *
 * `onAttempt(href)` is called instead of navigating: `href` is where the player was heading, or
 * null for Back. Once the player confirms, call the returned `release()` before navigating away, so
 * the guard lets that navigation through.
 */
export function useLeaveGuard(active: boolean, onAttempt: (href: string | null) => void): () => void {
  const released = useRef(false);
  const attempt = useRef(onAttempt);
  useEffect(() => {
    attempt.current = onAttempt;
  });

  // A fresh game (e.g. Play again after quitting was cancelled) is guarded again.
  useEffect(() => {
    if (active) released.current = false;
  }, [active]);

  // Reload / close: browsers show their own fixed message (custom text is not allowed).
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (released.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);

  // Links: capture phase, so this runs before Next's own link handling. Links that stay on this
  // page, open elsewhere, download, or use modifier keys are left alone.
  useEffect(() => {
    if (!active) return;
    const onClick = (event: MouseEvent) => {
      if (released.current) return;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      event.stopPropagation();
      attempt.current(url.pathname + url.search + url.hash);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [active]);

  // router.push from anywhere in the app (menus, buttons).
  useEffect(() => {
    if (!active) return;
    return setNavigationGuard((href) => {
      if (released.current) return false;
      attempt.current(href);
      return true;
    });
  }, [active]);

  // Back: a duplicate history entry absorbs the first press and opens the dialog instead.
  useEffect(() => {
    if (!active) return;
    window.history.pushState(window.history.state, '', window.location.href);
    const onPop = () => {
      if (released.current) return;
      window.history.pushState(window.history.state, '', window.location.href);
      attempt.current(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [active]);

  return useCallback(() => {
    released.current = true;
  }, []);
}
