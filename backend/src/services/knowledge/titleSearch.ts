import { keywords, PROVIDER_USER_AGENT, sameWord, specificWords } from './imageSearch';

/**
 * Title suggestions for Knowledge Hub articles ("hiro" → Atomic bombings of Hiroshima and Nagasaki…):
 * the names of real Wikipedia articles, most-read first, behind one small interface like the picture
 * and place searches next to it. No API key; only the typed words are sent, from the server.
 */
export interface TitleSuggestion {
  title: string;
  /** What it is, in a few words ("1945 attacks in Japan during WWII"). May be empty. */
  description: string;
}

export interface TitleSearchProvider {
  readonly name: string;
  search(query: string, limit: number, signal?: AbortSignal): Promise<TitleSuggestion[]>;
}

/** Pages that are lists or signposts rather than subjects. */
const NOT_A_SUBJECT = /^(lists? of|index of|outline of|features of)\b|\(disambiguation\)|^\d+$/i;
const SIGNPOST = /topics referred to|disambiguation|wikimedia/i;
/** Entertainment and sport share many names with history: kept, but after everything else. */
const OFF_SUBJECT = /\b(film|song|album|single|episodes?|video game|manga|anime|tv series|television series|footballer|actor|actress|singer|rapper|band|railway station|tank)\b/i;

/** Every typed word is (the beginning of) a different word of the title; the last one may be unfinished. */
export function matchesTitle(typed: string[], title: string): boolean {
  const words = keywords(title);
  return typed.every((w, i) => {
    const at = words.findIndex((x) => sameWord(w, x) || (i === typed.length - 1 && x.startsWith(w)));
    if (at < 0) return false;
    words.splice(at, 1);
    return true;
  });
}

/** Common words of Hindi titles typed in Latin letters, in English ("Haldighati ka yuddh" → haldighati battle). */
const HINGLISH: Record<string, string> = { yuddh: 'battle', yudh: 'battle', yudhh: 'battle', ladai: 'battle', jung: 'battle', jang: 'battle', andolan: 'movement', vidroh: 'rebellion', kranti: 'revolution', samrajya: 'empire', vansh: 'dynasty', itihas: 'history', mandir: 'temple', kila: 'fort', qila: 'fort', nadi: 'river', vishwa: 'world', bharat: 'india', khoj: 'discovery', batwara: 'partition', bantwara: 'partition', vibhajan: 'partition' };
const PARTICLES = new Set(['ka', 'ki', 'ke', 'ko', 'aur', 'mein', 'me', 'se', 'ne', 'hai', 'tha', 'thi', 'kab', 'kya', 'hua']);
export function fromHinglish(words: string[]): string[] {
  if (!words.some((w) => HINGLISH[w] || PARTICLES.has(w))) return words;
  const english = words.filter((w) => !PARTICLES.has(w)).map((w) => HINGLISH[w] ?? w);
  // "Vishwa yuddh" is a world war, not a battle.
  return english.map((w, i) => (w === 'battle' && english[i - 1] === 'world' ? 'war' : w));
}

export class WikipediaTitleProvider implements TitleSearchProvider {
  readonly name = 'Wikipedia';
  /** Until when Wikipedia asked not to be asked again (429 Retry-After). */
  private pausedUntil = 0;

  constructor(private readonly fetchImpl: typeof fetch = (...args) => fetch(...args)) {}

  private async pages(host: string, params: Record<string, string>, signal?: AbortSignal): Promise<TitleSuggestion[]> {
    if (Date.now() < this.pausedUntil) throw new Error('Wikipedia asked us to slow down');
    const url = `https://${host}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'description', ...params })}`;
    const res = await this.fetchImpl(url, { headers: { 'User-Agent': PROVIDER_USER_AGENT, Accept: 'application/json' }, signal });
    if (res.status === 429) this.pausedUntil = Date.now() + Math.min(Math.max(Number(res.headers.get('retry-after')) || 5, 1), 60) * 1000;
    if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
    const body = (await res.json()) as { error?: { code?: string }; query?: { pages?: Array<{ title: string; index?: number; description?: string }> } };
    if (body.error) throw new Error(`Wikipedia answered ${body.error.code ?? 'an error'}`);
    return (body.query?.pages ?? [])
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((p) => ({ title: p.title, description: p.description ?? '' }))
      .filter((p) => !NOT_A_SUBJECT.test(p.title) && !SIGNPOST.test(p.description));
  }

  async search(query: string, limit: number, signal?: AbortSignal): Promise<TitleSuggestion[]> {
    const all = keywords(query);
    if (!all.length) return [];
    const host = /\p{Script=Devanagari}/u.test(query) ? 'hi.wikipedia.org' : 'en.wikipedia.org';
    const inTitle = async (words: string[]) => {
      const found = await this.pages(
        host,
        {
          generator: 'search',
          gsrsearch: words.map((w, i) => `intitle:${w}${i === words.length - 1 && w.length >= 3 ? '*' : ''}`).join(' '),
          gsrnamespace: '0',
          gsrlimit: '30',
          // Well-known subjects first, not whichever title is shortest.
          gsrqiprofile: 'popular_inclinks_pv',
        },
        signal,
      );
      const fitting = found.filter((p) => matchesTitle(words, p.title));
      return [...fitting.filter((p) => !OFF_SUBJECT.test(p.description)), ...fitting.filter((p) => OFF_SUBJECT.test(p.description))];
    };
    let results = await inTitle(all);
    const english = fromHinglish(all);
    if (!results.length && english !== all && english.length) results = await inTitle(english);
    // A question ("who discovered electricity?") is no article's name: look for what it is about.
    const about = specificWords(all);
    if (!results.length && about.length < all.length) results = await inTitle(about);
    // A slip of the keyboard: Wikipedia's own completion forgives one.
    if (!results.length) results = await this.pages(host, { generator: 'prefixsearch', gpssearch: query, gpsnamespace: '0', gpslimit: '10' }, signal);
    return results.slice(0, limit);
  }
}

let provider: TitleSearchProvider = new WikipediaTitleProvider();
/** What the provider is asked for at once: enough to answer the next few letters without asking again. */
const FETCHED = 30;
const CACHE_MS = 12 * 3_600_000;
const CACHE_MAX = 300;
const recent = new Map<string, { at: number; results: TitleSuggestion[] }>();
const cached = (key: string) => {
  const hit = recent.get(key);
  return hit && Date.now() - hit.at < CACHE_MS ? hit.results : null;
};

export async function suggestTitles(query: string, limit: number, signal?: AbortSignal): Promise<TitleSuggestion[]> {
  const key = query.toLowerCase().replace(/\s+/g, ' ').trim();
  const hit = cached(key);
  if (hit) return hit.slice(0, limit);
  // "hiros" after "hiro": narrow the earlier answer while it still offers a choice.
  const words = keywords(key);
  for (let n = key.length - 1; n >= 3 && words.length; n--) {
    const narrowed = cached(key.slice(0, n))?.filter((s) => matchesTitle(words, s.title));
    if (narrowed && narrowed.length >= Math.min(limit, 5)) return narrowed.slice(0, limit);
  }
  const results = await provider.search(query, FETCHED, signal);
  recent.delete(key);
  recent.set(key, { at: Date.now(), results });
  if (recent.size > CACHE_MAX) recent.delete(recent.keys().next().value!);
  return results.slice(0, limit);
}

export const titleProviderName = () => provider.name;

/** Swaps the provider (tests use a fake; another service can be plugged in the same way). */
export function setTitleSearchProvider(next: TitleSearchProvider): void {
  provider = next;
  recent.clear();
}
