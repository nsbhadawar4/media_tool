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

/** Identifies this app to the provider, as Wikimedia's API policy asks. Carries nothing about any user. */
export const PROVIDER_USER_AGENT = 'media_tool-knowledge-hub/1.0 (image suggestions; server-side)';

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
  pageid: number;
  title: string;
  index?: number;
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

export class WikimediaCommonsProvider implements ImageSearchProvider {
  readonly name = 'Wikimedia Commons';
  /** Commons serves originals from upload.* and resized copies from thumb.*. */
  readonly imageHosts = ['upload.wikimedia.org', 'thumb.wikimedia.org'] as const;
  private readonly endpoint = 'https://commons.wikimedia.org/w/api.php';

  async search(query: string, limit: number, signal?: AbortSignal): Promise<ImageSuggestion[]> {
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      generator: 'search',
      // Photos and drawings only (no PDFs, audio or video), in the File: namespace.
      gsrsearch: `${query} filetype:bitmap`,
      gsrnamespace: '6',
      gsrlimit: String(Math.min(limit * 2, 40)),
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiurlwidth: '1600',
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|ObjectName|ImageDescription',
    });
    const res = await fetch(`${this.endpoint}?${params}`, {
      headers: { 'User-Agent': PROVIDER_USER_AGENT, Accept: 'application/json' },
      signal,
    });
    if (!res.ok) throw new Error(`Wikimedia Commons answered ${res.status}`);
    const body = (await res.json()) as { query?: { pages?: CommonsPage[] } };
    const pages = [...(body.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const out: ImageSuggestion[] = [];
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info || !info.mime || !/^image\/(jpeg|png|webp|gif)$/.test(info.mime)) continue;
      const imageUrl = httpsOnly(info.thumburl) || httpsOnly(info.url);
      if (!imageUrl) continue;
      // Tiny files (icons, flags at 20px) make poor covers.
      if ((info.width ?? 0) < 400 || (info.height ?? 0) < 250) continue;
      const meta = info.extmetadata ?? {};
      // Commons only renders its standard thumbnail steps (250, 330, 500, 960…): any other width is a 400.
      const thumb = imageUrl.replace(/\/(\d+)px-([^/]+)$/, '/500px-$2');
      out.push({
        id: `commons-${page.pageid}`,
        title: plain(meta.ObjectName?.value) || page.title.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''),
        thumbnailUrl: thumb,
        imageUrl,
        width: info.thumbwidth ?? info.width ?? 0,
        height: info.thumbheight ?? info.height ?? 0,
        author: once(plain(meta.Artist?.value)),
        license: plain(meta.LicenseShortName?.value),
        licenseUrl: httpsOnly(meta.LicenseUrl?.value),
        sourceUrl: httpsOnly(info.descriptionurl),
        provider: this.name,
      });
      if (out.length >= limit) break;
    }
    return out;
  }
}

let provider: ImageSearchProvider = new WikimediaCommonsProvider();

export function getImageSearchProvider(): ImageSearchProvider {
  return provider;
}

/** Swaps the provider (tests use a fake; another service can be plugged in the same way). */
export function setImageSearchProvider(next: ImageSearchProvider): void {
  provider = next;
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
