import { env } from '../../config/env';
import { logger } from '../../utils/logger';
import { articleNames } from './describe';
import { fromHinglish } from './titleSearch';

/**
 * Picture suggestions for Knowledge Hub articles, behind one small interface so the source can be
 * replaced (or another added) without touching the admin screens or the API: a provider answers a
 * search with candidate pictures and says which host its full-size files live on — the only host the
 * server will later download a chosen picture from (see importImage in the controller).
 *
 * The default is Wikimedia Commons: freely licensed pictures, no API key, and every result carries its
 * licence and author, which the article keeps as its credit line. Openverse (same terms, no key, its own
 * request limit) steps in when Commons is busy or has too little. Nothing is scraped from web pages.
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
  /** Pictures of the wider subject ("brain" for "Brain matures at 25 myth"), for when nothing else is found. */
  related?(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]>;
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

/** What a long title is about, widest last: it opens with its subject, so its first two words, then the first. */
function widerSubjects(title: string): string[][] {
  const words = specificWords(keywords(title.replace(/\s*\([^)]*\)/g, ''))).filter((w) => !/^\d+$/.test(w));
  return [words.slice(0, 2), words.slice(0, 1)].filter((w, i, all) => w.length > 0 && w.length !== all[i - 1]?.length);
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

/** Sharp when shown large; smaller ones are offered only when there are too few of these. */
const isLarge = (width = 0, height = 0) => Math.max(width, height) >= 1000 && Math.min(width, height) >= 600;

/** The large pictures, topped up to a row of six with smaller ones, in their order of relevance. */
function preferLarge<T extends { large: boolean }>(ranked: T[], limit: number): T[] {
  const small = Math.max(0, Math.min(limit, 6) - ranked.filter((r) => r.large).length);
  let used = 0;
  return ranked.filter((r) => r.large || used++ < small).slice(0, limit);
}

/** Address, size, author and licence of a file. */
const FILE_DETAILS = {
  prop: 'imageinfo',
  iiprop: 'url|size|mime|extmetadata',
  iiurlwidth: '1920',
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

  /** The files of the Commons category named like the title. Doesn't use search, so it works while that is busy. */
  private async categoryFiles(title: string, signal?: AbortSignal): Promise<CommonsPage[]> {
    const body = await this.api<{ query?: { pages?: CommonsPage[] } }>(this.commons, { generator: 'categorymembers', gcmtitle: `Category:${title}`, gcmtype: 'file', gcmlimit: '40', ...FILE_DETAILS }, signal);
    return body.query?.pages ?? [];
  }

  async related(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    for (const words of widerSubjects(query)) {
      const files = await this.files(words.join(' '), signal);
      const usable = files.filter((f) => {
        const name = fileName(f.title);
        return coverage(words, name) >= 0.5 && !NOT_A_COVER.test(name) && !OFFENSIVE.test(name) && !GRAPHIC.test(name);
      });
      const results = usable.map((f) => this.toSuggestion(f)).filter((s): s is ImageSuggestion => s !== null);
      if (results.length) return results.slice(0, limit);
    }
    return [];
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

    let failure: unknown = null;
    const fromArticles = async () => {
      // A title taken from the suggestions is an article's own name: without search, go straight to it.
      const found = await this.articles(host, query, signal).catch((err: unknown): ArticlePage[] => {
        failure = err;
        return [{ title: query }];
      });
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
    await fromArticles().catch((err: unknown) => (failure ??= err));
    if (!enough()) await fromFiles(query, 40, 0.5).catch((err: unknown) => (failure ??= err));
    if (!scores.size && failure) throw failure;
    let results = await this.pick(scores, details, limit, signal);
    if (results.length < limit && specific.length < wanted.length) {
      // A long or unusual title: look once more for just what it is about.
      const had = scores.size;
      await fromFiles(specific.join(' '), 10, 0).catch(() => undefined);
      if (scores.size > had) results = await this.pick(scores, details, limit, signal);
    }
    if (failure && results.length < Math.min(limit, 6)) {
      const had = scores.size;
      const files = await this.categoryFiles(query, signal).catch(() => []);
      files.forEach((page, i) => {
        details.set(fileName(page.title).toLowerCase(), page);
        add(fileName(page.title), 30 - i / 2);
      });
      if (scores.size > had) results = await this.pick(scores, details, limit, signal);
    }
    // Candidates that all turned out unusable, with a search that failed, is not "nothing exists".
    if (!results.length && failure) throw failure;
    return results;
  }

  /** The best-scored candidates that are usable covers, as suggestions. */
  private async pick(scores: Map<string, number>, details: Map<string, CommonsPage>, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    const ranked = [...scores].sort((a, b) => b[1] - a[1]).map(([name]) => name).slice(0, 50);
    const unknown = ranked.filter((n) => !details.has(n.toLowerCase()));
    if (unknown.length) (await this.describe(unknown, signal)).forEach((page, name) => details.set(name, page));
    const out: Array<{ large: boolean; s: ImageSuggestion }> = [];
    const seen = new Set<string>();
    for (const name of ranked) {
      const page = details.get(name.toLowerCase());
      const s = page && !seen.has(page.title) ? this.toSuggestion(page) : null;
      if (!s) continue;
      seen.add(page!.title);
      out.push({ s, large: isLarge(page!.imageinfo?.[0]?.width, page!.imageinfo?.[0]?.height) });
    }
    return preferLarge(out, limit).map((o) => o.s);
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

interface OpenverseImage {
  id: string;
  title?: string | null;
  url?: string;
  thumbnail?: string;
  foreign_landing_url?: string;
  creator?: string | null;
  license?: string;
  license_version?: string | null;
  license_url?: string | null;
  source?: string;
  width?: number | null;
  height?: number | null;
  mature?: boolean;
  tags?: Array<{ name?: string }> | null;
}

const OPENVERSE_SOURCES: Record<string, string> = { flickr: 'Flickr', wikimedia: 'Wikimedia Commons' };

function licenseName(license = '', version?: string | null): string {
  if (license === 'pdm') return 'Public domain';
  return [license === 'cc0' ? 'CC0' : `CC ${license.toUpperCase()}`, version].filter(Boolean).join(' ');
}

/** Openly licensed pictures from Flickr and Commons through Openverse; only licences that allow any use. */
export class OpenverseProvider implements ImageSearchProvider {
  readonly name = 'Openverse';
  readonly imageHosts = ['live.staticflickr.com', 'upload.wikimedia.org'] as const;
  /** Until when Openverse asked not to be asked again: up to a day once the anonymous allowance is used. */
  private pausedUntil = 0;

  constructor(private readonly fetchImpl: typeof fetch = (...args) => fetch(...args)) {}

  async search(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    // "Mercury (planet)": the brackets only tell articles apart.
    const subject = query.replace(/\s*\([^)]*\)/g, '').trim() || query;
    const specific = specificWords(keywords(subject));
    const results = await this.find(subject, specific, limit, signal);
    // A long or unusual title: look once more for just what it is about.
    const shorter = specific.join(' ');
    if (results.length || !shorter || shorter === subject.toLowerCase()) return results;
    return this.find(shorter, specific, limit, signal);
  }

  async related(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    for (const words of widerSubjects(query)) {
      const results = await this.find(words.join(' '), words, limit, signal);
      if (results.length) return results;
    }
    return [];
  }

  private async find(q: string, specific: string[], limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    if (Date.now() < this.pausedUntil) throw new Error('Openverse asked us to slow down');
    const params = new URLSearchParams({ q, page_size: '20', source: Object.keys(OPENVERSE_SOURCES).join(','), license_type: 'commercial,modification' });
    const res = await this.fetchImpl(`https://api.openverse.org/v1/images/?${params}`, { headers: { 'User-Agent': 'media_tool-knowledge-hub/1.0', Accept: 'application/json' }, signal });
    if (res.status === 429) this.pausedUntil = Date.now() + Math.min(Math.max(Number(res.headers.get('retry-after')) || 60, 1), 86_400) * 1000;
    if (!res.ok) throw new Error(`Openverse answered ${res.status}`);
    const body = (await res.json()) as { results?: OpenverseImage[] };
    const titles = new Set<string>();
    const out: Array<{ large: boolean; s: ImageSuggestion }> = [];
    for (const image of body.results ?? []) {
      const title = plain(image.title).replace(/^File:/i, '').replace(/\.(jpe?g|png|webp|gif)$/i, '');
      const words = `${title} ${(image.tags ?? []).map((t) => t.name ?? '').join(' ')}`;
      const imageUrl = httpsOnly(image.url);
      if (!imageUrl || image.mature || !/\.(jpe?g|png|webp|gif)$/i.test(new URL(imageUrl).pathname)) continue;
      if (!(this.imageHosts as readonly string[]).includes(new URL(imageUrl).hostname)) continue;
      if ((image.width ?? 0) < 400 || (image.height ?? 0) < 250) continue;
      if (NOT_A_COVER.test(title) || OFFENSIVE.test(words) || (GRAPHIC.test(words) && !GRAPHIC.test(q))) continue;
      if (coverage(specific, words) < 0.5) continue;
      // One photographer's series often shares a title: one of it is enough.
      if (titles.has(title.toLowerCase())) continue;
      titles.add(title.toLowerCase());
      const s: ImageSuggestion = {
        id: `openverse-${image.id}`,
        title: title || q,
        thumbnailUrl: httpsOnly(image.thumbnail) || imageUrl,
        thumbnailSrcSet: '',
        imageUrl,
        width: image.width ?? 0,
        height: image.height ?? 0,
        author: plain(image.creator),
        license: licenseName(image.license, image.license_version),
        licenseUrl: httpsOnly(image.license_url),
        sourceUrl: httpsOnly(image.foreign_landing_url),
        provider: OPENVERSE_SOURCES[image.source ?? ''] ?? this.name,
      };
      out.push({ s, large: isLarge(s.width, s.height) });
    }
    return preferLarge(out, limit).map((o) => o.s);
  }
}

/** The same file from two providers, whatever size either links to. */
const fileKey = (s: ImageSuggestion) => decodeURIComponent(new URL(s.imageUrl).pathname.split('/').pop() ?? '').replace(/^\d+px-/, '').toLowerCase();

/** Asks the first provider, and the second when that fails or finds less than a row of pictures. */
export class FallbackImageProvider implements ImageSearchProvider {
  readonly name: string;
  readonly imageHosts: readonly string[];

  constructor(
    private readonly first: ImageSearchProvider,
    private readonly second: ImageSearchProvider,
    /** How long the first may take, so the second still has time to answer. */
    private readonly patience = 9_000,
  ) {
    this.name = `${first.name} and ${second.name}`;
    this.imageHosts = [...new Set([...first.imageHosts, ...second.imageHosts])];
  }

  async search(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    const timeout = AbortSignal.timeout(this.patience);
    let failure: unknown = null;
    const found = await this.first.search(query, limit, signal ? AbortSignal.any([signal, timeout]) : timeout).catch((err: unknown) => {
      failure = err;
      return [] as ImageSuggestion[];
    });
    signal?.throwIfAborted();
    if (found.length >= Math.min(limit, 6)) return found;
    if (failure) logger.info(`[knowledge] ${this.first.name} is unavailable, asking ${this.second.name}: ${failure instanceof Error ? failure.message : String(failure)}`);
    const have = new Set(found.map(fileKey));
    const attempts = [
      () => this.second.search(query, limit, signal),
      // Nothing shows the title itself: its wider subject.
      () => (found.length ? undefined : this.first.related?.(query, limit, signal)),
      () => (found.length ? undefined : this.second.related?.(query, limit, signal)),
    ];
    for (const attempt of attempts) {
      try {
        const more = ((await attempt()) ?? []).filter((s) => !have.has(fileKey(s)));
        if (more.length) return [...found, ...more].slice(0, limit);
      } catch (err) {
        signal?.throwIfAborted();
        // The first one's answer stands: a second that is out of its allowance (for a day, at times) adds no doubt.
        if (failure) logger.info(`[knowledge] pictures from elsewhere failed too: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    // "Nothing found" is only certain when the first one has answered.
    if (!found.length && failure) throw failure;
    return found;
  }
}

/** Names of the articles a title means ("Batwara 1947" → Partition of India). */
type Recogniser = (title: string, signal?: AbortSignal) => Promise<string[]>;
const byAi: Recogniser = (title, signal) => articleNames(title, undefined, signal);
let recogniser: Recogniser = byAi;
/** A search under the title's own words that takes longer than this is unlikely to find much. */
const HEAD_START_MS = 2_500;

/**
 * Pictures for a title as it is worded and, when those are few, for the subject it means. Both run side
 * by side, so an unusual title costs little more time than a plain one.
 */
async function searchTitle(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
  const plenty = Math.min(limit, 6);
  const stop = new AbortController();
  const within = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;
  const words = keywords(query);
  const direct = provider.search(query, limit, within);
  // Hindi in Latin letters is seldom an article's name: ask at once what it means.
  const start = fromHinglish(words) !== words ? Promise.resolve() : Promise.race([direct.then((r) => r.length >= plenty && stop.abort(), () => undefined), new Promise((r) => setTimeout(r, HEAD_START_MS).unref())]);
  const meant = start.then(async () => {
    within.throwIfAborted();
    const names = (await recogniser(query, within)).filter((n) => n.toLowerCase() !== query.toLowerCase());
    for (const name of names.slice(0, 2)) {
      const found = await provider.search(name, limit, within);
      if (found.length) return found;
    }
    return [];
  });
  meant.catch(() => undefined);
  const [found, failure] = await direct.then((r) => [r, null] as const, (err: unknown) => [[] as ImageSuggestion[], err] as const);
  if (found.length >= plenty) {
    stop.abort();
    return found;
  }
  signal?.throwIfAborted();
  const others = await meant.catch((err: unknown) => {
    logger.info(`[knowledge] pictures for what "${query}" means: ${err instanceof Error ? err.message : String(err)}`);
    return [] as ImageSuggestion[];
  });
  const have = new Set(others.map(fileKey));
  const all = [...others, ...found.filter((s) => !have.has(fileKey(s)))].slice(0, limit);
  if (!all.length && failure) throw failure;
  return all;
}

let provider: ImageSearchProvider = new FallbackImageProvider(new WikimediaCommonsProvider(), new OpenverseProvider());

/** Recent answers, so going back to a title (or two editors on one subject) doesn't ask the provider again. */
const CACHE_MS = 12 * 3_600_000;
const CACHE_MAX = 200;
const recent = new Map<string, { at: number; results: ImageSuggestion[] }>();

export async function suggestImages(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
  const key = `${limit}:${query.toLowerCase().replace(/\s+/g, ' ').trim()}`;
  const hit = recent.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.results;
  const results = await searchTitle(query, limit, signal);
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

/** Swaps the provider (tests use a fake, and no AI unless they bring one; another service can be plugged in the same way). */
export function setImageSearchProvider(next: ImageSearchProvider, recognise: Recogniser = async () => []): void {
  provider = next;
  recogniser = recognise;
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
