import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Sora } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/lib/theme/ThemeContext';
// Runs before first paint: the administrator's allowed themes, then the visitor's own choice,
// then the default — so no page flashes the wrong theme (lib/theme/policy.ts).
import { HEAD_THEME_SCRIPT } from '@/lib/theme/policy';
import { SIDEBAR_BOOT_SCRIPT } from '@/lib/navigation/sidebarState';
import { ToastProvider } from '@/lib/toast/ToastContext';
import { AuthProvider } from '@/lib/auth/AuthContext';
import { QueryProvider } from '@/lib/QueryProvider';
import { Suspense } from 'react';
import { NavigationProgress } from '@/components/navigation/NavigationProgress';
import { ServiceWorkerRegistrar } from '@/components/pwa/ServiceWorkerRegistrar';
import { configuredSiteUrl } from '@/lib/site';

// Sora: the Emerald Mint theme's typeface — geometric and modern, close to Montserrat's
// proportions, so layouts and truncation stay as they were.
const sora = Sora({
  variable: '--font-sora',
  subsets: ['latin'],
  display: 'swap',
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

/**
 * Absolute base for URL metadata, only when the deployment states it (NEXT_PUBLIC_SITE_URL, or
 * Vercel's production domain) — never an invented one. The public pages fill it in from the
 * request's own origin otherwise; see lib/site.ts.
 */
const SITE_URL = configuredSiteUrl();

export const metadata: Metadata = {
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  title: 'media_tool — Private Media Library',
  description: 'A private, self-hosted photo, video and document manager.',
  robots: { index: false, follow: false },
  applicationName: 'media_tool',
  appleWebApp: {
    capable: true,
    title: 'media_tool',
    // The app draws its own background under the status bar and pads the header by the
    // safe-area inset, so the status bar sits over the app rather than beside it.
    statusBarStyle: 'black-translucent',
  },
  icons: {
    apple: '/icons/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Lets the app paint into the display cutout and home-indicator areas. Everything that
  // would otherwise land underneath them is padded by env(safe-area-inset-*).
  viewportFit: 'cover',
  // Zoom is deliberately left enabled. Pinning maximumScale would make the app feel more
  // like a native shell and would also stop anyone who needs to magnify text.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1418' },
  ],
};


export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning className={`${sora.variable} ${geistMono.variable} h-full`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: HEAD_THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_BOOT_SCRIPT }} />
      </head>
      {/*
        suppressHydrationWarning, for the same reason <html> carries it: browser
        extensions (password managers, grammar checkers, dark-mode tools) routinely add
        their own attributes to <body> before React hydrates, and React reports the
        resulting DOM as a mismatch it did not cause.

        Safe to suppress precisely here because this className is a constant — there is
        no server/client difference React could legitimately be reporting. The flag also
        only covers this element's own attributes, one level deep, so a real mismatch
        anywhere inside the app still surfaces normally.
      */}
      <body suppressHydrationWarning className="h-full min-h-full antialiased">
        {/* The navigation bar across every area — public site, library and admin panel.
            Suspense: it reads the query string, which a statically rendered page only knows
            in the browser. */}
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <QueryProvider>
          <ThemeProvider>
            <ToastProvider>
              <AuthProvider>{children}</AuthProvider>
            </ToastProvider>
          </ThemeProvider>
        </QueryProvider>
        <ServiceWorkerRegistrar />
      </body>
    </html>
  );
}
