import type { Metadata } from 'next';
import { Quicksand } from 'next/font/google';
import type { CSSProperties } from 'react';
import { siteMetadataBase, supportEmail } from '@/lib/site';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowRight,
  BookOpenText,
  ChevronDown,
  FileText,
  Headset,
  KeyRound,
  Lock,
  Mail,
  MailCheck,
  MessageSquareHeart,
  MonitorSmartphone,
  RectangleEllipsis,
  ShieldCheck,
  UserPlus,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { MarketingShell } from '@/components/marketing/MarketingShell';
import { FAQ_ITEMS } from '@/components/marketing/sections';
import { LOGIN_PATH } from '@/lib/auth/routes';
import { getServerCatalog } from '@/lib/server/contentCatalog';
import { homeBlocks, isSectionOn } from '@/lib/content/sections';
// This page's own theme; every rule in it is scoped to .mk-contact.
import './contact.css';

/** Quicksand, for this page only (as a variable the page's stylesheet uses). */
const quicksand = Quicksand({
  variable: '--font-quicksand',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

const METADATA: Metadata = {
  title: 'Contact — media_tool',
  description: 'How to get help with media_tool.',
  robots: { index: true, follow: true },
  alternates: { canonical: '/contact' },
};

/** Static metadata plus an absolute base for its URLs — see siteMetadataBase in lib/site.ts. */
export async function generateMetadata(): Promise<Metadata> {
  return { ...METADATA, metadataBase: await siteMetadataBase() };
}

interface Channel {
  icon: LucideIcon;
  title: string;
  body: string;
  link: { href: string; label: string } | null;
}

/** Only the help channels the app really has. */
const BASE_CHANNELS: readonly Channel[] = [
  {
    icon: KeyRound,
    title: 'Can’t sign in?',
    body: 'Reset your password with a 4-digit code sent to your email.',
    link: { href: '/forgot-password', label: 'Reset password' },
  },
  {
    icon: MessageSquareHeart,
    title: 'Feedback and ideas',
    body: 'Signed-in users can rate media_tool and leave a review from their Profile page. Every review is read by an administrator.',
    link: { href: LOGIN_PATH, label: 'Sign in to leave a review' },
  },
];

/** The password reset, step by step, exactly as the app does it. */
const RESET_STEPS: readonly { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Mail, title: 'Enter your email', body: 'Choose “Forgot password?” on the sign-in page and type the address you signed up with.' },
  { icon: RectangleEllipsis, title: 'Enter the 4-digit code', body: 'We email you a 4-digit code. Type it in to prove the account is yours.' },
  { icon: Lock, title: 'Choose a new password', body: 'Pick a new password and sign in. Your other devices are signed out.' },
];

/** The FAQ answers most often wanted here — the same text as the home page's FAQ. */
const FAQ_PICKS = ['I forgot my password. What now?', 'Who can see my files?', 'Does it cost anything?', 'Do I need to install anything?'];

/** What every account gets, as a strip under the hero — each one true of the app. */
const TRUST: readonly { icon: LucideIcon; label: string }[] = [
  { icon: Lock, label: 'Private to your account' },
  { icon: MonitorSmartphone, label: 'Runs in your browser' },
  { icon: MailCheck, label: 'Password reset by email' },
];

function SectionHead({ eyebrow, title, mark, body, light = false, center = false }: { eyebrow: string; title: string; mark?: string; body?: string; light?: boolean; center?: boolean }) {
  return (
    <div className={center ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      <p className={`ct-eyebrow ${center ? 'justify-center' : ''}`}>
        <span aria-hidden className="ct-eyebrow-line" />
        {eyebrow}
      </p>
      <h2 className={`mt-4 text-[30px] font-bold leading-[1.12] tracking-[-0.01em] sm:text-[40px] ${light ? 'text-[#0b0f12]' : 'text-white'}`}>
        {title} {mark && <span className="ct-mark">{mark}</span>}
      </h2>
      {body && <p className={`mt-4 text-[15px] leading-relaxed sm:text-[17px] ${light ? 'text-[#4a5560]' : 'text-[#c3cad1]'}`}>{body}</p>}
    </div>
  );
}

/** A glowing hexagon holding a headset, with the ways to get help beside it (decorative). */
function HeroArt() {
  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[460px]">
      <svg viewBox="0 0 400 400" className="ct-hex absolute inset-0 h-full w-full" fill="none">
        <defs>
          <linearGradient id="ct-hex-edge" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#67e8f9" />
            <stop offset="0.5" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#0891b2" />
          </linearGradient>
          <linearGradient id="ct-hex-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#123038" />
            <stop offset="1" stopColor="#0b1418" />
          </linearGradient>
          <radialGradient id="ct-hex-core" cx="0.5" cy="0.45" r="0.5">
            <stop offset="0" stopColor="#22d3ee" stopOpacity="0.35" />
            <stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path d="M200 18 L358 109 L358 291 L200 382 L42 291 L42 109 Z" stroke="#22d3ee" strokeOpacity="0.18" strokeWidth="2" />
        <path d="M200 44 L336 122 L336 278 L200 356 L64 278 L64 122 Z" fill="url(#ct-hex-fill)" stroke="url(#ct-hex-edge)" strokeWidth="4" />
        <path d="M200 44 L336 122 L336 278 L200 356 L64 278 L64 122 Z" fill="url(#ct-hex-core)" />
        <path d="M200 74 L310 137 L310 263 L200 326 L90 263 L90 137 Z" stroke="#22d3ee" strokeOpacity="0.25" strokeWidth="1.5" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="ct-hex-icon flex h-28 w-28 items-center justify-center rounded-full sm:h-32 sm:w-32">
          <Headset className="h-14 w-14 text-[#22d3ee] sm:h-16 sm:w-16" strokeWidth={1.5} />
        </span>
      </span>
      <ul className="absolute right-0 top-1/2 hidden -translate-y-1/2 flex-col gap-3 sm:flex">
        {[
          { icon: Mail, label: 'Email' },
          { icon: KeyRound, label: 'Reset' },
          { icon: MessageSquareHeart, label: 'Reviews' },
        ].map(({ icon: Icon, label }, i) => (
          <li key={label} className={`ct-chip flex items-center gap-3 rounded-xl py-2.5 pl-3 pr-6 text-base font-semibold text-white ${i === 1 ? '-translate-x-5' : ''}`}>
            <Icon className="h-5 w-5 text-[#22d3ee]" strokeWidth={2} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A managed section: switched off (/admin/content/sections), the page doesn't exist. */
export default async function ContactPage() {
  const catalog = await getServerCatalog();
  if (!isSectionOn(catalog, 'contact')) notFound();
  // Read on the server from the deployment's own email settings; only the address is used.
  const email = supportEmail();
  const channels: Channel[] = [
    ...(email
      ? [{ icon: Mail, title: 'Email us', body: `Questions, problems or feedback — write to ${email} and we’ll get back to you.`, link: { href: `mailto:${email}`, label: email } }]
      : []),
    ...BASE_CHANNELS,
    {
      icon: UserRound,
      title: 'Account questions',
      body: email
        ? `For anything about your account — including closing it — email ${email} from the address you signed up with.`
        : 'For anything about your account — including closing it — contact the media_tool administrator.',
      link: null,
    },
  ];
  // Help to read first: the FAQ only while the home page shows it; Privacy and Terms always.
  const faqShown = homeBlocks(catalog).some((b) => b.key === 'faq');
  const selfHelp: { icon: LucideIcon; title: string; body: string; href: string; label: string }[] = [
    ...(faqShown ? [{ icon: BookOpenText, title: 'Read the FAQ', body: 'Short answers on files, privacy, Trash, games and plans.', href: '/#faq', label: 'Open the FAQ' }] : []),
    { icon: ShieldCheck, title: 'Privacy', body: 'What media_tool keeps about you, and who can see your files.', href: '/privacy', label: 'Read the Privacy page' },
    { icon: FileText, title: 'Terms', body: 'The rules for using media_tool and your account.', href: '/terms', label: 'Read the Terms' },
    { icon: UserPlus, title: 'New here?', body: 'Create a free account — no card needed — and start organising.', href: '/signup', label: 'Create a free account' },
  ];
  const faqs = FAQ_PICKS.map((q) => FAQ_ITEMS.find((item) => item.q === q)).filter((item) => item !== undefined);

  return (
    <MarketingShell variant="contact" className={quicksand.variable}>
      {/* ---- Hero (dark) ---- */}
      <section className="ct-dark relative overflow-hidden">
        <span aria-hidden className="ct-streaks" />
        <span aria-hidden className="ct-dots left-6 top-10" />
        <span aria-hidden className="ct-dots bottom-10 right-8" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-8 lg:px-8 lg:pb-24 lg:pt-20">
          <div className="ct-rise text-center lg:text-left">
            <p className="ct-pill inline-flex items-center gap-2 rounded-full py-1.5 pl-2 pr-4 text-sm font-semibold text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#22d3ee]/15">
                <Headset className="h-3.5 w-3.5 text-[#22d3ee]" strokeWidth={2.4} />
              </span>
              Support
            </p>
            <h1 className="mt-6 text-[44px] font-bold leading-[1.05] tracking-[-0.02em] text-white sm:text-[64px]">
              <span className="block">Contact</span>
              <span className="ct-slant mt-3 inline-block px-6 py-1 text-[30px] text-[#04161b] sm:text-[44px]">Help &amp; support</span>
            </h1>
            <p className="mx-auto mt-6 max-w-lg text-[16px] leading-relaxed text-[#c3cad1] sm:text-lg lg:mx-0">
              The quickest way to get help depends on what you need.
            </p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center lg:justify-start">
              <Link href="/forgot-password" className="ct-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-7 text-[15px] font-bold">
                Reset password <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
              {email ? (
                <a href={`mailto:${email}`} className="ct-btn-ghost inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-7 text-[15px] font-bold">
                  Email us
                </a>
              ) : (
                <Link href="#channels" className="ct-btn-ghost inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-7 text-[15px] font-bold">
                  See all options
                </Link>
              )}
            </div>
            <ul className="mt-9 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-[14px] text-[#c3cad1] lg:justify-start">
              {TRUST.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-2">
                  <Icon aria-hidden className="h-4 w-4 text-[#22d3ee]" strokeWidth={2.2} />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <div className="ct-rise [animation-delay:120ms]">
            <HeroArt />
          </div>
        </div>
      </section>

      {/* ---- The help channels (dark) ---- */}
      <section id="channels" className="ct-dark ct-dark-2 relative overflow-hidden scroll-mt-20">
        <span aria-hidden className="ct-streaks ct-streaks-flip" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <SectionHead eyebrow="Get in touch" title="Ways to" mark="reach us" body="Pick the one that fits — each goes straight to the right place." />
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {channels.map(({ icon: Icon, title, body, link }, i) => (
              <article key={title} style={{ '--i': i } as CSSProperties} className="ct-card ct-card-dark flex gap-5 rounded-2xl p-6 sm:p-7">
                <span className="ct-icon flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
                  <Icon aria-hidden className="h-5 w-5" strokeWidth={2.1} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-white">{title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-[#c3cad1] [overflow-wrap:anywhere]">{body}</p>
                  {link && (
                    <Link href={link.href} className="ct-link mt-3 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold [overflow-wrap:anywhere]">
                      {link.label} <span aria-hidden className="ct-arrow">→</span>
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---- Locked out? The reset, step by step (light) ---- */}
      <section className="ct-light relative overflow-hidden">
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <SectionHead light center eyebrow="Locked out?" title="Back in, in" mark="three steps" body="Resetting your password takes a minute and needs only your email." />
          <ol className="relative mt-12 grid gap-5 md:grid-cols-3">
            <span aria-hidden className="ct-step-line absolute left-[16%] right-[16%] top-8 hidden h-0.5 md:block" />
            {RESET_STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} style={{ '--i': i } as CSSProperties} className="ct-card ct-card-light relative flex flex-col items-center rounded-2xl px-6 pb-7 pt-0 text-center">
                <span className="ct-step -mt-0 flex h-16 w-16 items-center justify-center">
                  <Icon aria-hidden className="h-6 w-6 text-[#0e7490]" strokeWidth={2} />
                </span>
                <span className="mt-4 text-xs font-bold uppercase tracking-[0.2em] text-[#0891b2]">Step {i + 1}</span>
                <h3 className="mt-1.5 text-lg font-bold text-[#0b0f12]">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[#4a5560]">{body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 text-center">
            <Link href="/forgot-password" className="ct-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-7 text-[15px] font-bold">
              Reset my password <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ---- Help to read first (dark) ---- */}
      <section className="ct-dark relative overflow-hidden">
        <span aria-hidden className="ct-streaks" />
        <span aria-hidden className="ct-dots right-8 top-10" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <SectionHead eyebrow="Self-help" title="Find it" mark="yourself" body="Many answers are already written down." />
          <div className={`mt-10 grid gap-5 sm:grid-cols-2 ${selfHelp.length > 3 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
            {selfHelp.map(({ icon: Icon, title, body, href, label }, i) => (
              <Link key={title} href={href} style={{ '--i': i } as CSSProperties} className="ct-card ct-card-dark ct-tile group flex flex-col rounded-2xl p-6">
                <span className="ct-icon flex h-12 w-12 items-center justify-center rounded-xl">
                  <Icon aria-hidden className="h-5 w-5" strokeWidth={2.1} />
                </span>
                <h3 className="mt-5 text-lg font-bold text-white">{title}</h3>
                <p className="mt-1.5 flex-1 text-[15px] leading-relaxed text-[#c3cad1]">{body}</p>
                <span className="ct-link mt-4 inline-flex items-center gap-1.5 text-[15px] font-bold">
                  {label} <span aria-hidden className="ct-arrow">→</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ---- Common questions (light) ---- */}
      <section className="ct-light ct-light-2 relative overflow-hidden">
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14 lg:px-8">
          <SectionHead light eyebrow="Questions" title="Asked" mark="often" body="The questions people most often bring to support, answered." />
          <div className="space-y-3.5">
            {faqs.map(({ q, a, icon: Icon }) => (
              <details key={q} name="contact-faq" className="ct-faq group rounded-2xl">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 px-5 py-4 text-left text-[15px] font-bold text-[#0b0f12] sm:px-6 [&::-webkit-details-marker]:hidden">
                  <Icon aria-hidden className="h-5 w-5 shrink-0 text-[#0891b2]" strokeWidth={2} />
                  <span className="flex-1">{q}</span>
                  <ChevronDown aria-hidden className="h-5 w-5 shrink-0 text-[#4a5560] transition-transform duration-300 group-open:rotate-180 group-open:text-[#0891b2]" />
                </summary>
                <p className="px-5 pb-5 pl-14 text-[15px] leading-relaxed text-[#4a5560] sm:px-6 sm:pl-[3.75rem]">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ---- Still need a hand? (dark) ---- */}
      <section className="relative px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="ct-cta relative mx-auto max-w-5xl overflow-hidden rounded-[1.75rem] px-6 py-14 text-center sm:px-12 sm:py-16">
          <span aria-hidden className="ct-streaks" />
          <div className="relative mx-auto max-w-2xl">
            <p className="ct-eyebrow justify-center">
              <span aria-hidden className="ct-eyebrow-line" />
              Still stuck?
            </p>
            <h2 className="mt-4 text-[30px] font-bold leading-[1.12] text-white sm:text-[42px]">
              We’re <span className="ct-mark">here to help</span>
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-[#c3cad1] sm:text-[17px]">
              {email ? `Write to ${email} — or sign in to leave a review from your Profile page.` : 'Sign in to leave a review from your Profile page — every review is read by an administrator.'}
            </p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              {email && (
                <a href={`mailto:${email}`} className="ct-btn inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-7 text-[15px] font-bold [overflow-wrap:anywhere]">
                  <Mail aria-hidden className="h-4 w-4" /> Email us
                </a>
              )}
              <Link href={LOGIN_PATH} className={`${email ? 'ct-btn-ghost' : 'ct-btn'} inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-7 text-[15px] font-bold`}>
                Sign in <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
