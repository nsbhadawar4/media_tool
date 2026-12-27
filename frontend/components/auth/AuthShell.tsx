import { Suspense, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Check } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { isPathOpen } from '@/lib/navigation/pageAccess';
import { getPageAccess } from '@/lib/server/pageAccess';

/** The way back to the website; gone while the landing page is hidden, since it would only lead back here. */
async function BackToHome() {
  if (!isPathOpen(await getPageAccess(), '/')) return null;
  return (
    <Link
      href="/"
      className="auth-shell-back inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      <ArrowLeft className="h-4 w-4" />
      Back to home
    </Link>
  );
}

/**
 * Frame for the sign-in, sign-up and password-recovery pages, in the home page's theme.
 *
 * `mk-root mk-home` gives these pages the home page's light palette whatever the site's
 * appearance setting (globals.css, "Home page theme"), so the way in looks like the website the
 * visitor just came from. Wide screens get a banner-style photo panel on the left, with the same
 * heavy capitals and amber offset shadow as the home page's hero; narrow screens get the form
 * alone, under a slim brand bar.
 */
export function AuthShell({
  eyebrow,
  title,
  highlight,
  description,
  image,
  points,
  children,
}: {
  eyebrow: string;
  title: string;
  /** The heading's second line, in the brand blue. */
  highlight: string;
  description: string;
  /** A photo from public/images/hero. */
  image: string;
  /** Three short promises, each with a tick. */
  points: readonly string[];
  children: ReactNode;
}) {
  return (
    <div className="mk-root mk-home auth-shell app-viewport-min-h relative grid bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="auth-shell-media relative isolate hidden overflow-hidden lg:sticky lg:top-0 lg:block lg:h-svh lg:self-start">
        <Image src={image} alt="" fill preload sizes="178vh" className="object-cover" />
        <span aria-hidden className="auth-shell-shade absolute inset-0" />

        <div className="relative flex h-full min-h-full flex-col justify-between p-10 xl:p-14">
          <Link href="/" className="group inline-flex w-fit items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70" aria-label="media_tool home">
            <Logo className="h-9 w-9 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105" />
            <span className="text-base font-semibold tracking-tight text-white">media_tool</span>
          </Link>

          <div className="max-w-xl py-12">
            <p className="mk-hs-eyebrow inline-flex items-center gap-3 text-[13px] font-bold uppercase tracking-[0.22em]">
              <span aria-hidden className="mk-hs-line h-0.5 w-10 shrink-0 rounded-full" />
              {eyebrow}
            </p>
            <p className="mk-hs-title mt-5 text-[44px] font-extrabold uppercase leading-[1.05] xl:text-[54px]">
              <span className="block">{title}</span>
              <span className="mk-hs-hl block">{highlight}</span>
            </p>
            <p className="mk-hs-desc mt-5 max-w-md text-pretty text-lg leading-relaxed">{description}</p>
            <ul className="mt-8 space-y-3.5">
              {points.map((point) => (
                <li key={point} className="flex items-center gap-3 text-[15px] font-medium text-white">
                  <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-white">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
          </div>

          <p className="text-sm text-white/70">© {new Date().getFullYear()} media_tool · Your photos, videos and documents, private by default.</p>
        </div>
      </aside>

      <main className="auth-shell-form relative flex min-w-0 flex-col">
        <div className="mk-safe-top flex h-16 shrink-0 items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <Link href="/" className="group inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 lg:invisible" aria-label="media_tool home">
            <Logo className="h-8 w-8" />
            <span className="text-[15px] font-semibold tracking-tight text-foreground">media_tool</span>
          </Link>
          <Suspense fallback={null}>
            <BackToHome />
          </Suspense>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-4 pb-12 pt-4 sm:px-6 lg:px-10">{children}</div>
      </main>
    </div>
  );
}
