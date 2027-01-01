import { Fragment } from 'react';
import type { Metadata } from 'next';
import { siteMetadataBase } from '@/lib/site';
import { MarketingShell, currentViewer } from '@/components/marketing/MarketingShell';
import type { Viewer } from '@/components/marketing/nav';
import {
  DocumentsSection,
  Faq,
  FAQ_ITEMS,
  Features,
  FinalCta,
  GamesSection,
  Hero,
  Highlights,
  HowItWorks,
  KidGamesSection,
  LearnByClassSection,
  Pricing,
  SecuritySection,
} from '@/components/marketing/sections';
import { getServerCatalog } from '@/lib/server/contentCatalog';
import { enforcePage, getPageAccess } from '@/lib/server/pageAccess';
import { isPathOpen } from '@/lib/navigation/pageAccess';
import { resolveCatalog, type ResolvedCatalog } from '@/lib/content/catalog';
import { homeBlocks, isSectionOn, type HomeBlock } from '@/lib/content/sections';
import { classCards } from '@/lib/content/learnPaths';
import { PublicReviews } from '@/components/reviews/PublicReviews';

const TITLE = 'media_tool — Your Digital World, Organized';
const DESCRIPTION =
  'Store, organize and manage your photos, videos and documents in one secure place. Private folders, in-app previews and search — in any browser.';

const METADATA: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // The app's pages stay out of search (root layout); the public site is meant to be found.
  robots: { index: true, follow: true },
  alternates: { canonical: '/' },
  keywords: ['media library', 'photo organizer', 'document manager', 'private cloud storage'],
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'media_tool',
    title: TITLE,
    description: DESCRIPTION,
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
};

/** Static metadata plus an absolute base for its URLs — see siteMetadataBase in lib/site.ts. */
export async function generateMetadata(): Promise<Metadata> {
  return { ...METADATA, metadataBase: await siteMetadataBase() };
}

/** FAQ structured data, built from the same answers the page shows. */
const FAQ_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_ITEMS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: { '@type': 'Answer', text: item.a },
  })),
};

/**
 * The public website, open to everyone — unless an administrator hid it (Admin → Manage Pages): then
 * visitors get the sign-in page and signed-in users their own area.
 */
/**
 * Rendered per request: which sections show, and in what order, is set by administrators
 * (/admin/content/sections) and applies on the next request. If the database can't be reached
 * the code's own layout is used instead.
 */
export const dynamic = 'force-dynamic';

/** What a block needs: which sections are on, and the catalog as administrators set it. */
interface Ctx {
  on: (key: string) => boolean;
  /** A feature (Games, Kid Games) is switched on — its master switch, not its home page block. */
  featureOn: (key: string) => boolean;
  catalog: ResolvedCatalog;
  /** Who is looking (session cookie): signed in, the sign-up and sign-in buttons lead to their own area. */
  viewer: Viewer;
  /** The class pages are open to whoever is looking: not for signed-in users of 18 and over. */
  classesOpen: boolean;
}

/**
 * The Kid Games block's content: the listed classes that have games on the landing page, each with
 * how many of those games it has and its own subjects — class first, never one subject list for all
 * classes. Switching games (or a class or subject) off for the landing page is reflected here.
 */
function kidGamesProps(catalog: ResolvedCatalog) {
  // Without the managed catalog there is nothing to list (the block then stays out).
  if (!catalog.fromServer) return { classes: [], totalGames: 0 };
  const classes = catalog.classViews
    .map((c) => ({
      ...c,
      games: catalog.landingKidGames(c.level).length,
      subjects: catalog
        .subjectsFor(c.level)
        .filter((s) => catalog.landingKidGames(c.level, s.key).length > 0)
        .map((s) => s.title),
    }))
    .filter((c) => c.games > 0);
  return { classes, totalGames: catalog.landingKidGames().length };
}

const SECTION: Record<string, (ctx: Ctx) => React.ReactNode> = {
  // The classes come straight after the headline (while Kid Games, where they live, is on).
  // Classes come only from the managed catalog (none from code when it can't be read), and what
  // shows is decided in Manage Courses — visible classes — not by the Kid Games feature switch.
  hero: ({ on, catalog, featureOn, viewer, classesOpen }) => <Hero featuresLink={on('features')} kidGames={featureOn('kid-games')} security={on('security')} learning={classesOpen} classes={classesOpen && catalog.fromServer ? catalog.classViews : []} viewer={viewer} />,
  highlights: () => <Highlights />,
  features: () => <Features />,
  documents: () => <DocumentsSection />,
  // Learn by Class: every listed class, the same data and card as the app. Its pages belong to
  // Kid Games, so it shows only while that feature is on.
  // The visible classes from Manage Courses (this block has its own switch on the Landing page
  // settings). Game counts only while Kid Games, where the games are played, is open.
  classes: ({ catalog, featureOn, classesOpen }) => classesOpen && <LearnByClassSection status={catalog.fromServer ? 'ready' : 'error'} classes={classCards(catalog, featureOn('kid-games'))} kidGamesOn={featureOn('kid-games')} />,
  // Games and Kid Games: only while the feature is on AND opted in to the home page (homeBlocks);
  // each lists only the games switched on for the landing page. Empty, the block isn't rendered.
  games: ({ catalog, viewer }) => <GamesSection games={catalog.landingArcadeGames} viewer={viewer} />,
  'kid-games': ({ catalog, viewer }) => {
    const props = kidGamesProps(catalog);
    return props.totalGames > 0 ? <KidGamesSection {...props} viewer={viewer} /> : null;
  },
  'how-it-works': () => <HowItWorks />,
  security: () => <SecuritySection />,
  // Approved, published reviews only (the server decides); a polished empty state otherwise.
  reviews: () => (
    <section id="reviews" className="mk-section relative px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <PublicReviews className="mx-auto max-w-7xl" />
    </section>
  ),
  pricing: ({ viewer }) => <Pricing viewer={viewer} />,
  faq: ({ on }) => <Faq contactLink={on('contact')} />,
  cta: ({ viewer }) => <FinalCta viewer={viewer} />,
};

/** A section an administrator added: its title and text, as a simple band (plain text only). */
function CustomSection({ block }: { block: HomeBlock }) {
  return (
    <section id={block.key} className="px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
      <div className="mx-auto max-w-3xl text-center">
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{block.title}</h2>
        {block.description && <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-muted sm:text-lg">{block.description}</p>}
      </div>
    </section>
  );
}

export default async function HomePage() {
  await enforcePage('/');
  const raw = await getServerCatalog();
  const blocks = homeBlocks(raw);
  const shown = new Set(blocks.map((b) => b.key));
  const viewer = await currentViewer();
  const ctx: Ctx = { viewer, classesOpen: isPathOpen(await getPageAccess(), '/classes'), catalog: resolveCatalog(raw), featureOn: (key) => isSectionOn(raw, key), on: (key) => shown.has(key) || (key === 'contact' && isSectionOn(raw, key)) };
  return (
    <MarketingShell variant="home">
      {/* Only while the FAQ itself is shown. */}
      {blocks.some((b) => b.key === 'faq') && (
        <script
          type="application/ld+json"
          // Static content defined above; `<` is escaped so the JSON can never close the tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(FAQ_JSON_LD).replace(/</g, '\\u003c') }}
        />
      )}
      {blocks.map((block) => (
        <Fragment key={block.key}>{block.custom ? <CustomSection block={block} /> : SECTION[block.key]?.(ctx)}</Fragment>
      ))}
    </MarketingShell>
  );
}
