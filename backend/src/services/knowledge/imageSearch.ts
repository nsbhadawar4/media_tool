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
function sameWord(a: string, b: string): boolean {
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

/** Pictures that are about a page rather than its subject: icons, logos, maps of dialects, signatures… */
const NOT_A_COVER = /\b(icon|logo|signature|symbol|wikiquote|wiktionary|commons|ambox|edit-clear|question book|padlock)\b/i;
/** Wartime propaganda with slurs in its name is never suggested. */
const OFFENSIVE = /\b(japs?|nigg\w*|coons?)\b/i;
/** About the subject, but seldom what a cover should show: ranked below photographs and paintings. */
const DOCUMENT = /(map|atlas|chart|diagram|(?<!photo)graph|leaflet|letter|document|telegram|memorandum|newspaper|strike ?order|radius|casualties|renunciation|poster|animation|animated)(?![a-z])/i;
/** Pictures of injuries are part of the record, not of a list to pick a cover from. */
const GRAPHIC = /\b(corpses?|burned|burns|incinerated|victims?|wounds)\b/i;
/** What a picture shows is said first; a long caption may go on to compare it with something else. */
const CAPTION_START = 110;
const fileName = (title: string) => title.replace(/^File:/i, '').replace(/_/g, ' ').trim();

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

  /** Commons' own file search. No filetype: filter — popular titles make that query time out. */
  private async files(query: string, signal?: AbortSignal): Promise<string[]> {
    const body = await this.api<{ query?: { search?: Array<{ title: string }> } }>(this.commons, { list: 'search', srsearch: query, srnamespace: '6', srlimit: '20', srprop: '' }, signal);
    return (body.query?.search ?? []).map((r) => fileName(r.title));
  }

  /** Address, size, author and licence of named files (at most 50 — the API's own limit). */
  private async describe(names: string[], signal?: AbortSignal): Promise<Map<string, CommonsPage>> {
    const body = await this.api<{ query?: { pages?: CommonsPage[] } }>(
      this.commons,
      {
        titles: names.map((n) => `File:${n}`).join('|'),
        prop: 'imageinfo',
        iiprop: 'url|size|mime|extmetadata',
        iiurlwidth: '1600',
        iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|ObjectName',
      },
      signal,
    );
    return new Map((body.query?.pages ?? []).map((p) => [fileName(p.title).toLowerCase(), p]));
  }

  async search(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    const wanted = keywords(query);
    const host = /\p{Script=Devanagari}/u.test(query) ? 'hi.wikipedia.org' : 'en.wikipedia.org';
    const scores = new Map<string, number>();
    const add = (name: string, score: number, caption = '') => {
      if (!name || NOT_A_COVER.test(name) || OFFENSIVE.test(name) || !/\.(jpe?g|png|webp|gif)$/i.test(name)) return;
      // A recent event's snapshot (a 2024 flower show) is not what an article about the past is after.
      const recentYear = name.match(/\b20[0-3]\d\b/)?.[0];
      const ranked = score - (GRAPHIC.test(`${name} ${caption}`) ? 90 : DOCUMENT.test(`${name} ${caption}`) ? 45 : 0) - (recentYear && !query.includes(recentYear) ? 25 : 0);
      if (ranked > (scores.get(name) ?? -Infinity)) scores.set(name, ranked);
    };

    const fromArticles = async () => {
      const found = await this.articles(host, query, signal);
      const related = found.map((a) => ({ ...a, match: coverage(wanted, a.title) }));
      // The article the title is about: the best match among the first results.
      const best = related.slice(0, 4).reduce<(typeof related)[number] | null>((top, a) => (a.match >= 0.5 && a.match > (top?.match ?? 0) ? a : top), null);
      related.forEach((a, i) => a.pageimage && a.match >= 0.5 && add(fileName(a.pageimage), (a === best ? 100 : 45 - i * 3) + a.match * 20));
      if (best) {
        // A picture whose name or caption says everything the title does beats one that merely comes early
        // (an article on a long struggle opens with its beginnings, not with the day it was won).
        const says = (p: { name: string; caption: string }) => coverage(wanted, `${p.name} ${p.caption}`);
        const pictures = await this.articlePictures(host, best.title, signal);
        pictures.forEach((p, i) => add(p.name, 60 - Math.min(i, 10) * 2 + says(p) * 45 + (says(p) === 1 ? 10 : 0), p.caption));
        // Too few of those: a second article wholly about the title may have them.
        const second = related.find((a) => a !== best && a.match === 1 && a.pageimage);
        if (second && pictures.filter((p) => says(p) === 1).length < limit - 1) {
          const others = await this.articlePictures(host, second.title, signal).catch(() => []);
          others.filter((p) => says(p) === 1).forEach((p, i) => add(p.name, 88 - i * 3, p.caption));
        }
      }
    };
    const fromFiles = async () => {
      (await this.files(query, signal)).forEach((name, i) => {
        const match = coverage(wanted, name);
        if (match >= 0.5) add(name, 40 - i + match * 25);
      });
    };
    let failure: unknown = null;
    await fromArticles().catch((err: unknown) => (failure = err));
    let results = await this.pick(scores, limit, signal);
    if (results.length < limit) {
      const had = scores.size;
      await fromFiles().catch((err: unknown) => (failure ??= err));
      if (scores.size > had) results = await this.pick(scores, limit, signal);
      if (!scores.size && failure) throw failure;
    }
    if (results.length < limit && wanted.length > 1) {
      // A long or unusual title: look once more for its most distinctive words, any of them.
      const main = [...wanted].sort((a, b) => b.length - a.length).slice(0, 3);
      const more = await this.files(main.join(' OR '), signal).catch(() => []);
      more.forEach((name, i) => coverage(main, name) > 0 && add(name, 10 - i / 2 + coverage(wanted, name) * 10));
      if (more.length) results = await this.pick(scores, limit, signal);
    }
    return results;
  }

  /** The best-scored candidates that are usable covers, as suggestions. */
  private async pick(scores: Map<string, number>, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    if (!scores.size) return [];
    const ranked = [...scores].sort((a, b) => b[1] - a[1]).map(([name]) => name).slice(0, 50);
    const pages = await this.describe(ranked, signal);
    const out: ImageSuggestion[] = [];
    const seen = new Set<string>();
    for (const name of ranked) {
      const page = pages.get(name.toLowerCase());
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
    return {
      id: `commons-${page.pageid}`,
      title: plain(meta.ObjectName?.value) || fileName(page.title).replace(/\.[a-z0-9]+$/i, ''),
      // Commons only renders its standard thumbnail steps (250, 330, 500, 960…): any other width is a 400.
      thumbnailUrl: imageUrl.replace(/\/(\d+)px-([^/]+)$/, (all, width: string, file: string) => (Number(width) > 500 ? `/500px-${file}` : all)),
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
