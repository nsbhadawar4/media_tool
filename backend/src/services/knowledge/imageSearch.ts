import { env } from '../../config/env';
import { logger } from '../../utils/logger';

/**
 * Picture suggestions for Knowledge Hub articles, behind one small interface so the source can be
 * replaced (or another added) without touching the admin screens or the API: a provider answers a
 * search with candidate pictures and says which host its full-size files live on — the only host the
 * server will later download a chosen picture from (see importImage in the controller).
 *
 * The default is Wikimedia Commons: freely licensed pictures, no API key, and every result carries its
 * licence and author, which the article keeps as its credit line. Nothing is scraped from web pages.
 */
export interface ImageSuggestion {
  /** Stable id within the provider (for React keys and de-duplication). */
  id: string;
  title: string;
  /** Small preview for the picker. */
  thumbnailUrl: string;
  /** The same preview in several sizes (an <img srcset>), so it is sharp on every screen. May be empty. */
  thumbnailSrcSet?: string;
  /** The picture to keep (a large rendition, downloaded and optimised by the server on selection). */
  imageUrl: string;
  width: number;
  height: number;
  /** Credit line parts. */
  author: string;
  license: string;
  licenseUrl: string;
  /** The picture's own page at the provider (where its licence is stated). */
  sourceUrl: string;
  provider: string;
}

export interface ImageSearchProvider {
  /** Shown in the picker ("Wikimedia Commons") and stored with the credit. */
  readonly name: string;
  /** Hosts its image files are served from; a chosen picture is fetched only from one of these. */
  readonly imageHosts: readonly string[];
  search(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]>;
}

/**
 * Identifies this app to the provider, as Wikimedia's API policy asks. Carries nothing about any user.
 * With a website or e-mail in IMAGE_SEARCH_CONTACT Wikimedia allows 200 requests a minute instead of
 * 10 (a search takes three); it is only ever sent when the site's owner has set it.
 */
export const PROVIDER_USER_AGENT = `media_tool-knowledge-hub/1.0 (${env.imageSearchContact || 'image suggestions; server-side'})`;

/** Plain text from the provider's HTML snippets (author names often arrive as links). */
function plain(html: unknown): string {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/** Commons templates often print a name twice ("Unknown author Unknown author"): keep one copy. */
function once(text: string): string {
  const words = text.split(' ');
  const half = words.length / 2;
  return Number.isInteger(half) && half > 0 && words.slice(0, half).join(' ') === words.slice(half).join(' ') ? words.slice(0, half).join(' ') : text;
}

const httpsOnly = (url: unknown) => (typeof url === 'string' && /^https:\/\//.test(url) ? url : '');

interface CommonsPage {
  pageid?: number;
  title: string;
  index?: number;
  missing?: boolean;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    width?: number;
    height?: number;
    mime?: string;
    descriptionurl?: string;
    extmetadata?: Record<string, { value?: unknown } | undefined>;
  }>;
}

interface ArticlePage {
  title: string;
  index?: number;
  pageimage?: string;
}

/** Words that say nothing about the subject. */
const STOP_WORDS = new Set(
  'a an and are as at by for from had has have how in into is it its of on or that the their this to was were what when where which who whom why with during after before between about event events history story का की के में से और को पर ने एक है था थे थी'.split(' '),
);

/** The words of a title that carry its meaning, lower-cased ("Hiroshima and Nagasaki" → hiroshima, nagasaki). */
export function keywords(text: string): string[] {
  const words = text
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu);
  return [...new Set((words ?? []).filter((w) => (w.length > 1 || /\p{N}/u.test(w)) && !STOP_WORDS.has(w)))];
}

/** The same word, or two forms of one ("india" / "indian", "bombing" / "bombings"). */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.length - short.length <= 4 && long.startsWith(short);
}

/** How much of `wanted` a text covers, 0–1. */
export function coverage(wanted: string[], text: string): number {
  if (!wanted.length) return 0;
  const words = keywords(text);
  return wanted.filter((w) => words.some((x) => sameWord(w, x))).length / wanted.length;
}

/** Words many subjects share: alone they don't say which battle, war or discovery is meant. */
const COMMON_WORDS = new Set(
  'ancient attack attacks battle battles bombing bombings civil discover discovered discoveries discovery dynasty emperor empire famous fight first freedom great historical independence invasion invent invented invention king kingdom massacre modern movement old partition queen rebellion revolt revolution rise second siege third treaty war wars world'.split(' '),
);

/** The words that single the subject out ("Battle of Panipat" → panipat); all of them when none does. */
export function specificWords(words: string[]): string[] {
  const specific = words.filter((w) => !COMMON_WORDS.has(w));
  return specific.length ? specific : words;
}

/** Pictures that are about a page rather than its subject: icons, logos, maps of dialects, signatures… */
const NOT_A_COVER = /\b(icon|logo|signature|symbol|coat of arms|wikiquote|wiktionary|commons|ambox|edit-clear|question book|padlock)\b/i;
/** Wartime propaganda with slurs in its name is never suggested. */
const OFFENSIVE = /\b(japs?|nigg\w*|coons?)\b/i;
/** About the subject, but seldom what a cover should show: ranked below photographs and paintings. */
const DOCUMENT = /(flag of|map|atlas|chart|diagram|(?<!photo)graph|leaflet|letter|document|telegram|memorandum|newspaper|strike ?order|radius|casualties|renunciation|poster|animation|animated)(?![a-z])/i;
/** Pictures of injuries are part of the record, not of a list to pick a cover from. */
const GRAPHIC = /\b(corpses?|burned|burns|incinerated|victims?|wounds)\b/i;
/** What a picture shows is said first; a long caption may go on to compare it with something else. */
const CAPTION_START = 110;
const fileName = (title: string) => title.replace(/^File:/i, '').replace(/_/g, ' ').trim();

/** Address, size, author and licence of a file. */
const FILE_DETAILS = {
  prop: 'imageinfo',
  iiprop: 'url|size|mime|extmetadata',
  iiurlwidth: '1600',
  iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|ObjectName',
};

/**
 * Pictures from Wikimedia Commons, chosen for relevance rather than by a file-name search alone:
 * Wikipedia finds the article a title is about, whose own pictures (picked by its editors) come
 * first, with the lead pictures of closely related articles; Commons' own search fills in only when
 * those are too few. A candidate that shares nothing with the title is never offered.
 */
export class WikimediaCommonsProvider implements ImageSearchProvider {
  readonly name = 'Wikimedia Commons';
  /** Commons serves originals from upload.* and resized copies from thumb.*. */
  readonly imageHosts = ['upload.wikimedia.org', 'thumb.wikimedia.org'] as const;
  private readonly commons = 'https://commons.wikimedia.org/w/api.php';

  /** Until when Wikimedia asked not to be asked again (429 Retry-After). */
  private pausedUntil = 0;

  constructor(private readonly fetchImpl: typeof fetch = (...args) => fetch(...args)) {}

  private async json<T>(url: string, signal?: AbortSignal): Promise<T> {
    if (Date.now() < this.pausedUntil) throw new Error('Wikimedia asked us to slow down');
    const res = await this.fetchImpl(url, { headers: { 'User-Agent': PROVIDER_USER_AGENT, Accept: 'application/json' }, signal });
    // Asked to slow down: leave it alone for as long as it says instead of asking again.
    if (res.status === 429) this.pausedUntil = Date.now() + Math.min(Math.max(Number(res.headers.get('retry-after')) || 5, 1), 60) * 1000;
    if (!res.ok) throw new Error(`Wikimedia answered ${res.status}`);
    const body = (await res.json()) as T & { error?: { code?: string } };
    // MediaWiki reports trouble ("search is too busy") with a 200: that is a failure, not "no results".
    if (body.error) throw new Error(`Wikimedia answered ${body.error.code ?? 'an error'}`);
    return body;
  }

  private api<T>(endpoint: string, params: Record<string, string>, signal?: AbortSignal) {
    return this.json<T>(`${endpoint}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`, signal);
  }

  /** Wikipedia articles a title may be about, best first, each with its (free) lead picture. */
  private async articles(host: string, query: string, signal?: AbortSignal): Promise<ArticlePage[]> {
    const body = await this.api<{ query?: { pages?: ArticlePage[] } }>(
      `https://${host}/w/api.php`,
      { generator: 'search', gsrsearch: query, gsrnamespace: '0', gsrlimit: '8', prop: 'pageimages', piprop: 'name', pilicense: 'free', pilimit: '8' },
      signal,
    );
    return [...(body.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  }

  /** The pictures of one Wikipedia article, in reading order. */
  private async articlePictures(host: string, title: string, signal?: AbortSignal): Promise<Array<{ name: string; caption: string }>> {
    const body = await this.json<{ items?: Array<{ title?: string; type?: string; caption?: { text?: string } }> }>(`https://${host}/api/rest_v1/page/media-list/${encodeURIComponent(title.replace(/ /g, '_'))}`, signal);
    // The local name of the File: namespace differs per language ("चित्र:"); Commons knows only File:.
    return (body.items ?? []).filter((i) => i.type === 'image' && i.title).map((i) => ({ name: fileName(i.title!.replace(/^[^:]+:/, 'File:')), caption: (i.caption?.text ?? '').slice(0, CAPTION_START) }));
  }

  /** Commons' own file search, details included. No filetype: filter — popular titles make that query time out. */
  private async files(query: string, signal?: AbortSignal): Promise<CommonsPage[]> {
    const body = await this.api<{ query?: { pages?: CommonsPage[] } }>(this.commons, { generator: 'search', gsrsearch: query, gsrnamespace: '6', gsrlimit: '40', ...FILE_DETAILS }, signal);
    return [...(body.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  }

  /** Address, size, author and licence of named files (at most 50 — the API's own limit). */
  private async describe(names: string[], signal?: AbortSignal): Promise<Map<string, CommonsPage>> {
    const body = await this.api<{ query?: { pages?: CommonsPage[] } }>(
      this.commons,
      {
        titles: names.map((n) => `File:${n}`).join('|'),
        ...FILE_DETAILS,
      },
      signal,
    );
    return new Map((body.query?.pages ?? []).map((p) => [fileName(p.title).toLowerCase(), p]));
  }

  async search(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    const wanted = keywords(query);
    const specific = specificWords(wanted);
    const about = (text: string) => coverage(specific, text) > 0;
    const host = /\p{Script=Devanagari}/u.test(query) ? 'hi.wikipedia.org' : 'en.wikipedia.org';
    const scores = new Map<string, number>();
    const details = new Map<string, CommonsPage>();
    const add = (name: string, score: number, caption = '') => {
      if (!name || NOT_A_COVER.test(name) || OFFENSIVE.test(name) || !/\.(jpe?g|png|webp|gif)$/i.test(name)) return;
      if (GRAPHIC.test(`${name} ${caption}`) && !GRAPHIC.test(query)) return;
      // A recent event's snapshot (a 2024 flower show) is not what an article about the past is after.
      const recentYear = name.match(/\b20[0-3]\d\b/)?.[0];
      const ranked = score - (DOCUMENT.test(`${name} ${caption}`) ? 45 : 0) - (recentYear && !query.includes(recentYear) ? 25 : 0);
      if (ranked > (scores.get(name) ?? -Infinity)) scores.set(name, ranked);
    };
    // Some candidates turn out too small or the wrong kind of file: gather a few to spare.
    const enough = () => scores.size >= limit + 6;

    const fromArticles = async () => {
      const found = await this.articles(host, query, signal);
      // Sharing only a common word ("Battle of Plassey" for "Battle of Panipat") is not a match.
      const related = found.map((a) => ({ ...a, match: about(a.title) ? coverage(wanted, a.title) : 0 }));
      // The article the title is about: the best match among the first results.
      const best = related.slice(0, 4).reduce<(typeof related)[number] | null>((top, a) => (a.match >= 0.5 && a.match > (top?.match ?? 0) ? a : top), null);
      related.forEach((a, i) => a.pageimage && a.match >= 0.5 && add(fileName(a.pageimage), (a === best ? 100 : 45 - i * 3) + a.match * 20));
      if (!best) return;
      // A picture whose name or caption says everything the title does beats one that merely comes early
      // (an article on a long struggle opens with its beginnings, not with the day it was won).
      const says = (p: { name: string; caption: string }) => coverage(wanted, `${p.name} ${p.caption}`);
      const pictures = await this.articlePictures(host, best.title, signal);
      pictures.forEach((p, i) => add(p.name, 60 - Math.min(i, 10) * 2 + says(p) * 45 + (says(p) === 1 ? 10 : 0), p.caption));
      // Too few that say it: other articles wholly about the title (the second and third Battle of Panipat).
      const clear = pictures.filter((p) => says(p) === 1).length;
      for (const [n, other] of related.filter((a) => a !== best && a.match >= best.match).slice(0, 2).entries()) {
        if (enough() && (n > 0 || !other.pageimage || clear >= 3)) break;
        const others = await this.articlePictures(host, other.title, signal).catch(() => []);
        others.forEach((p, i) => add(p.name, says(p) === 1 ? 88 - i * 3 : 40 - n * 5 - Math.min(i, 10) + says(p) * 20, p.caption));
      }
    };
    /** Commons' files whose name says what the title does. */
    const fromFiles = async (search: string, base: number, least: number) => {
      (await this.files(search, signal)).forEach((page, i) => {
        const name = fileName(page.title);
        details.set(name.toLowerCase(), page);
        const match = coverage(wanted, name);
        if (match >= least && about(name)) add(name, base - i / 2 + match * 25);
      });
    };
    let failure: unknown = null;
    await fromArticles().catch((err: unknown) => (failure = err));
    if (!enough()) await fromFiles(query, 40, 0.5).catch((err: unknown) => (failure ??= err));
    if (!scores.size && failure) throw failure;
    let results = await this.pick(scores, details, limit, signal);
    if (results.length < limit && specific.length < wanted.length) {
      // A long or unusual title: look once more for just what it is about.
      const had = scores.size;
      await fromFiles(specific.join(' '), 10, 0).catch(() => undefined);
      if (scores.size > had) results = await this.pick(scores, details, limit, signal);
    }
    return results;
  }

  /** The best-scored candidates that are usable covers, as suggestions. */
  private async pick(scores: Map<string, number>, details: Map<string, CommonsPage>, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    const ranked = [...scores].sort((a, b) => b[1] - a[1]).map(([name]) => name).slice(0, 50);
    const unknown = ranked.filter((n) => !details.has(n.toLowerCase()));
    if (unknown.length) (await this.describe(unknown, signal)).forEach((page, name) => details.set(name, page));
    const out: ImageSuggestion[] = [];
    const seen = new Set<string>();
    for (const name of ranked) {
      const page = details.get(name.toLowerCase());
      const s = page && !seen.has(page.title) ? this.toSuggestion(page) : null;
      if (!s) continue;
      seen.add(page!.title);
      out.push(s);
      if (out.length >= limit) break;
    }
    return out;
  }

  private toSuggestion(page: CommonsPage): ImageSuggestion | null {
    const info = page.imageinfo?.[0];
    if (!info?.mime || !/^image\/(jpeg|png|webp|gif)$/.test(info.mime)) return null;
    const imageUrl = httpsOnly(info.thumburl) || httpsOnly(info.url);
    if (!imageUrl) return null;
    // Tiny files (icons, flags at 20px) make poor covers.
    if ((info.width ?? 0) < 400 || (info.height ?? 0) < 250) return null;
    const meta = info.extmetadata ?? {};
    // Commons only renders its standard thumbnail steps (250, 330, 500, 960…): any other width is a 400.
    // For a file under 1600px the API answers with the original itself, far too heavy for a small preview.
    const [, folder, file] = info.url?.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(\w\/\w\w)\/([^/?]{1,150}\.(?:jpe?g|png|gif))(?:\?|$)/i) ?? [];
    const sized = (width: number) => `https://upload.wikimedia.org/wikipedia/commons/thumb/${folder}/${file}/${width}px-${file}`;
    const sizes = file ? [330, 500, 960].filter((w) => w < (info.width ?? 0)) : [];
    return {
      id: `commons-${page.pageid}`,
      title: plain(meta.ObjectName?.value) || fileName(page.title).replace(/\.[a-z0-9]+$/i, ''),
      thumbnailUrl: sizes.includes(500) ? sized(500) : imageUrl,
      thumbnailSrcSet: sizes.map((w) => `${sized(w)} ${w}w`).join(', '),
      imageUrl,
      width: info.thumbwidth ?? info.width ?? 0,
      height: info.thumbheight ?? info.height ?? 0,
      author: once(plain(meta.Artist?.value)),
      license: plain(meta.LicenseShortName?.value),
      licenseUrl: httpsOnly(meta.LicenseUrl?.value),
      sourceUrl: httpsOnly(info.descriptionurl),
      provider: this.name,
    };
  }
}

let provider: ImageSearchProvider = new WikimediaCommonsProvider();

/** Recent answers, so going back to a title (or two editors on one subject) doesn't ask the provider again. */
const CACHE_MS = 12 * 3_600_000;
const CACHE_MAX = 200;
const recent = new Map<string, { at: number; results: ImageSuggestion[] }>();

export async function suggestImages(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
  const key = `${limit}:${query.toLowerCase().replace(/\s+/g, ' ').trim()}`;
  const hit = recent.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.results;
  const results = await provider.search(query, limit, signal);
  if (results.length) {
    recent.delete(key);
    recent.set(key, { at: Date.now(), results });
    if (recent.size > CACHE_MAX) recent.delete(recent.keys().next().value!);
  }
  return results;
}

export function getImageSearchProvider(): ImageSearchProvider {
  return provider;
}

/** Swaps the provider (tests use a fake; another service can be plugged in the same way). */
export function setImageSearchProvider(next: ImageSearchProvider): void {
  provider = next;
  recent.clear();
}

/**
 * Downloads a chosen suggestion — only from the provider's own image host, over https, without
 * following redirects elsewhere, at most 15 MB and only if it is an image. Anything else is refused,
 * so this can never be used to make the server fetch an arbitrary address.
 */
export async function downloadSuggestedImage(url: string, fetchImpl: typeof fetch = fetch): Promise<Buffer> {
  const p = getImageSearchProvider();
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new ImageImportError('Not a valid image address');
  }
  if (target.protocol !== 'https:' || !p.imageHosts.includes(target.hostname) || target.username || target.password || (target.port && target.port !== '443')) {
    throw new ImageImportError(`Only pictures suggested from ${p.name} can be imported`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetchImpl(target, { headers: { 'User-Agent': PROVIDER_USER_AGENT }, redirect: 'error', signal: controller.signal });
    if (!res.ok) throw new ImageImportError(`The picture could not be downloaded (${res.status})`);
    const type = res.headers.get('content-type') ?? '';
    if (!/^image\//.test(type)) throw new ImageImportError('That address is not a picture');
    const declared = Number(res.headers.get('content-length') ?? 0);
    const MAX = 15 * 1024 * 1024;
    if (declared > MAX) throw new ImageImportError('That picture is too large to import');
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > MAX) throw new ImageImportError('That picture is too large to import');
    return data;
  } catch (err) {
    if (err instanceof ImageImportError) throw err;
    logger.warn(`[knowledge] image import failed: ${err instanceof Error ? err.message : String(err)}`);
    throw new ImageImportError('The picture could not be downloaded. Try another one or upload your own.');
  } finally {
    clearTimeout(timer);
  }
}

export class ImageImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageImportError';
  }
}
