import type { Metadata } from 'next';
import { LearnByClassSection } from '@/components/marketing/sections';
import { getServerCatalog } from '@/lib/server/contentCatalog';
import { resolveCatalog } from '@/lib/content/catalog';
import { isSectionOn } from '@/lib/content/sections';
import { classCards } from '@/lib/content/learnPaths';
import { siteMetadataBase } from '@/lib/site';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Classes — media_tool',
    description: 'Fun, engaging and structured learning, class by class.',
    alternates: { canonical: '/classes' },
    metadataBase: await siteMetadataBase(),
  };
}

export default async function ClassesPage() {
  const raw = await getServerCatalog();
  const catalog = resolveCatalog(raw);
  return (
    // The section's own top padding is for its place on the home page; here it opens the page.
    <div className="[&_.mk-section]:pt-4! sm:[&_.mk-section]:pt-5! [&_.mk-panel]:pt-0!">
      <h1 className="sr-only">Classes</h1>
      <LearnByClassSection status={catalog.fromServer ? 'ready' : 'error'} classes={classCards(catalog, isSectionOn(raw, 'kid-games'))} kidGamesOn={isSectionOn(raw, 'kid-games')} retryHref="/classes" />
    </div>
  );
}
