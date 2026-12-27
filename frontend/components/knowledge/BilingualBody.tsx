'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { knowledgeApi, type KnowledgeBlock } from '@/lib/api/knowledge';
import { ArticleBody } from './ArticleBody';
import { LanguageSwitch, type ArticleLanguage } from './LanguageSwitch';

/**
 * An article's description with its English | हिन्दी switch. Always opens in English. An article that has
 * no Hindi yet gets it when the first reader asks (the server translates it once and keeps it).
 * Without a `slug` (the admin preview) nothing is asked for.
 */
export function BilingualBody({ english, hindi, slug }: { english: KnowledgeBlock[]; hindi: KnowledgeBlock[]; slug?: string }) {
  const [language, setLanguage] = useState<ArticleLanguage>('en');
  const [fetched, setFetched] = useState<KnowledgeBlock[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const translated = hindi.length ? hindi : fetched;

  const choose = async (next: ArticleLanguage) => {
    setMessage('');
    if (next === 'en' || translated.length) return setLanguage(next);
    if (!slug) return setMessage('No Hindi yet. Use “Translate to Hindi” in the editor, or it is made when the first reader chooses Hindi.');
    setLoading(true);
    try {
      setFetched((await knowledgeApi.readInHindi(slug)).data.content);
      setLanguage('hi');
    } catch (err) {
      setMessage(err instanceof Error && err.message ? err.message : 'The Hindi version is not available right now. Please try again in a minute.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <LanguageSwitch value={language} onChange={(v) => void choose(v)} disabled={loading} />
        <p role="status" className="inline-flex items-center gap-2 text-sm text-muted">
          {loading && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
          {loading ? <span lang="hi">हिन्दी में तैयार हो रहा है…</span> : message}
        </p>
      </div>
      <div lang={language} aria-busy={loading}>
        <ArticleBody blocks={language === 'hi' ? translated : english} />
      </div>
    </>
  );
}
