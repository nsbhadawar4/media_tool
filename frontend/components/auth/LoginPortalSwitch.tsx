import Link from 'next/link';
import { ShieldCheck, UserRound } from 'lucide-react';
import { ADMIN_LOGIN_PATH, LOGIN_PATH } from '@/lib/auth/routes';
import { cn } from '@/utils/cn';

const PORTALS = [
  { value: 'user' as const, label: 'User', href: LOGIN_PATH, icon: UserRound },
  { value: 'admin' as const, label: 'Administrator', href: ADMIN_LOGIN_PATH, icon: ShieldCheck },
];

/**
 * The User / Administrator switch at the top of both sign-in cards. Each side is its own page
 * (/login and /admin/login) with its own form, and the backend accepts only that side's
 * accounts, so this is navigation (links), not a tab that changes which endpoint one form uses.
 * Styled like AuthTabs, so it reads as part of the same card.
 */
export function LoginPortalSwitch({ current }: { current: 'user' | 'admin' }) {
  const activeIndex = PORTALS.findIndex((p) => p.value === current);
  return (
    <nav aria-label="Sign in as" className="relative grid grid-cols-2 rounded-xl border border-border bg-surface/70 p-1">
      <span
        aria-hidden
        className="absolute bottom-1 top-1 rounded-lg bg-surface-elevated shadow-card ring-1 ring-border transition-transform duration-300 ease-[var(--ease-out)]"
        style={{ left: 4, width: 'calc((100% - 8px) / 2)', transform: `translateX(${activeIndex * 100}%)` }}
      />
      {PORTALS.map(({ value, label, href, icon: Icon }) => {
        const selected = value === current;
        return (
          <Link
            key={value}
            href={href}
            replace
            aria-current={selected ? 'page' : undefined}
            className={cn(
              'relative z-10 inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 text-[13px] font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
              selected ? 'pointer-events-none text-foreground' : 'text-muted hover:text-foreground-soft',
            )}
          >
            <Icon className={cn('h-4 w-4 transition-colors', selected && 'text-accent')} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
