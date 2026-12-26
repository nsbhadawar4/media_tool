import { setTimeout } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import { HISTORIC_PLACES } from './historicPlaces';

/**
 * Place search for Knowledge Hub articles ("Raj" → Rajasthan, Rajkot, Rajgir…), behind one small
 * interface like the picture search next to it, so the source can be replaced without touching the
 * admin form or the API. Two sources, neither with an API key:
 *
 *  1. A built-in index of every country, state and city of 15,000+ people, former names included
 *     ("Constantinople"), and of well-known historical places (historicPlaces.ts). It answers at once and can't be out of service or over a limit.
 *  2. Photon (photon.komoot.io), OpenStreetMap's search-as-you-type geocoder, only for what the index
 *     doesn't know: battlefields, monuments, villages, historical regions. (Nominatim, OpenStreetMap's
 *     other geocoder, forbids autocomplete.) Only the typed words are sent, from the server.
 */
export interface LocationSuggestion {
  id: string;
  /** "Rajkot" */
  name: string;
  /** What an article keeps and shows: "Rajkot, Gujarat, India". */
  label: string;
  /** Another name it was found by ("Constantinople" for Istanbul). */
  alias?: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
  /** [west, south, east, north] when the provider knows the extent — for fitting the map to it. */
  bounds: [number, number, number, number] | null;
}

export interface LocationSearchProvider {
  readonly name: string;
  search(query: string, limit: number, signal?: AbortSignal): Promise<LocationSuggestion[]>;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    state?: string;
    country?: string;
    /** [west, north, east, south] */
    extent?: [number, number, number, number];
  };
}

/** Lower case, without accents or punctuation: "Rāj-kot" → "raj kot". */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

/** Every typed word starts a word of the place, its region or its country — at least one in its own name. */
function matches(query: string, p: { name: string; region: string; country: string }): boolean {
  const own = fold(p.name).split(' ');
  const all = [...own, ...fold(p.region).split(' '), ...fold(p.country).split(' ')];
  const typed = fold(query).split(' ').filter(Boolean);
  return typed.every((w) => all.some((x) => x.startsWith(w))) && typed.some((w) => own.some((x) => x.startsWith(w)));
}

/** What is worth naming in an article: places, battlefields, monuments, old countries, rivers — not shops and streets. */
const NOTABLE = new Set(['place', 'historic', 'boundary', 'natural', 'water', 'waterway', 'tourism', 'leisure', 'military', 'island']);
const NOT_NOTABLE = new Set(['hotel', 'guest_house', 'hostel', 'motel', 'apartment', 'resort', 'fitness_centre', 'isolated_dwelling', 'pitch', 'playground', 'house']);

export class PhotonProvider implements LocationSearchProvider {
  readonly name = 'OpenStreetMap';

  constructor(
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
    private readonly endpoint = 'https://photon.komoot.io/api/',
    private readonly pauses: readonly number[] = [1000],
  ) {}

  private async ask(query: string, limit: number, signal?: AbortSignal): Promise<PhotonFeature[]> {
    // A light preference for India, where several places share a name ("Hyderabad"): fame still decides first.
    const params = new URLSearchParams({ q: query, limit: String(limit), lang: 'en', lat: '22', lon: '79', zoom: '5', location_bias_scale: '0.2' });
    const send = () => this.fetchImpl(`${this.endpoint}?${params}`, { headers: { 'User-Agent': 'media_tool-knowledge-hub/1.0 (location search; server-side)', Accept: 'application/json' }, signal });
    let res = await send();
    // The public server turns quick successions away for a moment: wait, then ask once or twice more.
    for (const wait of this.pauses) {
      if (res.status !== 429 && res.status !== 503) break;
      await setTimeout(wait, undefined, { signal });
      res = await send();
    }
    if (!res.ok) throw new Error(`Photon answered ${res.status}`);
    const body = (await res.json()) as { features?: PhotonFeature[] };
    return body.features ?? [];
  }

  async search(query: string, limit: number, signal?: AbortSignal): Promise<LocationSuggestion[]> {
    const places = (await this.ask(query, 30, signal))
      .filter((f) => NOTABLE.has(f.properties?.osm_key ?? '') && !NOT_NOTABLE.has(f.properties?.osm_value ?? ''))
      .map(toSuggestion)
      .filter((s) => s !== null);
    const found = unique(places.filter((s) => matches(query, s)));
    // Nothing by that spelling: the closest places it knows (a former name, a typing slip).
    return found.length ? found.slice(0, limit) : unique(places).slice(0, 5);
  }
}

function toSuggestion(f: PhotonFeature): LocationSuggestion | null {
  const p = f.properties ?? {};
  const [longitude, latitude] = f.geometry?.coordinates ?? [];
  if (!p.name || typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  const country = p.osm_value === 'country' ? p.name : (p.country ?? '');
  const region = p.state && p.state !== p.name ? p.state : '';
  const label = labelOf(p.name, region, country);
  const e = p.extent;
  return {
    id: `osm-${p.osm_type ?? ''}${p.osm_id ?? label}`,
    name: p.name,
    label,
    region: region.slice(0, 120),
    country: country.slice(0, 120),
    latitude,
    longitude,
    bounds: e && e.length === 4 && e.every(Number.isFinite) ? [e[0], Math.min(e[1], e[3]), e[2], Math.max(e[1], e[3])] : null,
  };
}

/** "Rajkot, Gujarat, India" — but "Hiroshima, Japan", not "Hiroshima, Hiroshima Prefecture, Japan". */
function labelOf(name: string, region: string, country: string): string {
  const shownRegion = fold(region).startsWith(fold(name)) ? '' : region;
  return [name, shownRegion, country === name ? '' : country].filter(Boolean).join(', ').slice(0, 200);
}

/** One of each label: OpenStreetMap often holds a town as a point and again as an area. */
function unique(list: LocationSuggestion[]): LocationSuggestion[] {
  const seen = new Set<string>();
  return list.filter((s) => {
    const key = fold(s.label);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

interface IndexedPlace extends LocationSuggestion {
  /** Country, state, town or historical place. */
  kind: 'c' | 's' | 't' | 'h';
  population: number;
  /** Its names, folded: the current one first. */
  names: string[];
  aliases: string[];
}

/** The built-in index (gazetteerData.ts), unpacked on the first search and kept. */
export class GazetteerProvider implements LocationSearchProvider {
  readonly name = 'GeoNames';
  private static places: Promise<IndexedPlace[]> | null = null;

  private static async load(): Promise<IndexedPlace[]> {
    const { GAZETTEER } = await import('./gazetteerData');
    const rows = gunzipSync(Buffer.from(GAZETTEER, 'base64')).toString('utf8').split('\n').map((l) => l.split('\t'));
    const countries = new Map(rows.filter((r) => r[0] === 'n').map((r) => [r[3], r[1]]));
    const historic = HISTORIC_PLACES.map(([name, region, country, latitude, longitude, aliases, bounds]): IndexedPlace => ({
      id: `historic-${fold(name).replace(/ /g, '-')}`,
      kind: 'h',
      name,
      label: labelOf(name, region, country),
      region,
      country,
      latitude,
      longitude,
      bounds: bounds ?? null,
      population: 0,
      names: [name, ...aliases].map(fold),
      aliases,
    }));
    const places = rows
      .filter((r) => r[0] !== 'n')
      .map((r, i) => {
        const [kind, name, region, code, latitude, longitude, population, others, bounds] = r;
        const country = countries.get(code) ?? '';
        const aliases = others ? others.split('|') : [];
        const box = bounds ? bounds.split(',').map(Number) : [];
        return {
          id: `geo-${i}`,
          kind: kind as IndexedPlace['kind'],
          name,
          label: labelOf(name, region, country),
          region: kind === 's' ? name : region,
          country,
          latitude: Number(latitude),
          longitude: Number(longitude),
          bounds: box.length === 4 ? (box as [number, number, number, number]) : null,
          population: Number(population),
          names: [name, ...aliases].map(fold),
          aliases,
        };
      });
    return [...places, ...historic];
  }

  async search(query: string, limit: number): Promise<LocationSuggestion[]> {
    const places = await (GazetteerProvider.places ??= GazetteerProvider.load());
    // "Hiroshima, Japan": the words after the name may be its region or country.
    const typed = fold(query).split(' ').filter(Boolean);
    if (!typed.length) return [];
    const whole = typed.join(' ');
    const scored: Array<{ place: IndexedPlace; score: number; alias?: string }> = [];
    for (const place of places) {
      // Which of its names starts with the first word typed (or has a word that does)?
      let at = place.names.findIndex((n) => n.startsWith(typed[0]));
      const start = at >= 0;
      if (!start) at = place.names.findIndex((n) => n.includes(` ${typed[0]}`));
      if (at < 0) continue;
      if (typed.length > 1) {
        const words = `${place.names[at]} ${fold(place.region)} ${fold(place.country)}`.split(' ');
        if (!typed.every((w) => words.some((x) => x.startsWith(w)))) continue;
      }
      const size = place.kind === 'c' ? 40 : place.kind === 's' ? 34 : place.kind === 'h' ? 24 : Math.log10(place.population + 1) * 5;
      const exact = place.names[0] === whole || (typed.length > 1 && fold(place.label) === whole) ? 30 : place.names.includes(whole) ? 24 : 0;
      scored.push({ place, score: size + exact + (start ? 12 : 0) - (at > 0 ? 8 : 0) + (place.country === 'India' ? 5 : 0), alias: at > 0 ? place.aliases[at - 1] : undefined });
    }
    scored.sort((a, b) => b.score - a.score);
    const results = scored.slice(0, limit * 3).map(({ place: p, alias }) => ({ id: p.id, name: p.name, label: p.label, ...(alias ? { alias } : {}), region: p.region, country: p.country, latitude: p.latitude, longitude: p.longitude, bounds: p.bounds }));
    return unique(results).slice(0, limit);
  }
}

/** The built-in index first; the online search only for what it doesn't know. */
export class CombinedProvider implements LocationSearchProvider {
  readonly name = 'GeoNames, OpenStreetMap';
  private pausedUntil = 0;

  constructor(
    private readonly index: LocationSearchProvider = new GazetteerProvider(),
    private readonly online: LocationSearchProvider = new PhotonProvider(),
  ) {}

  async search(query: string, limit: number, signal?: AbortSignal): Promise<LocationSuggestion[]> {
    const known = await this.index.search(query, limit, signal);
    const typed = fold(query);
    if (known.length >= 3 || known.some((s) => [s.name, s.label, s.alias ?? ''].some((n) => fold(n) === typed))) return known;
    try {
      if (Date.now() < this.pausedUntil) throw new Error('the online place search is resting after a failure');
      // Nobody waits long for a suggestion.
      const limited = AbortSignal.any([AbortSignal.timeout(4_000), ...(signal ? [signal] : [])]);
      return unique([...known, ...(await this.online.search(query, limit, limited))]).slice(0, limit);
    } catch (err) {
      // Down or turning us away: leave it alone for a while instead of asking on every keystroke.
      if (!signal?.aborted && Date.now() >= this.pausedUntil) this.pausedUntil = Date.now() + 60_000;
      // Something to choose from beats an error message.
      if (known.length) return known;
      throw err;
    }
  }
}

let provider: LocationSearchProvider = new CombinedProvider();
const CACHE_MS = 24 * 3_600_000;
const CACHE_MAX = 500;
const recent = new Map<string, { at: number; results: LocationSuggestion[] }>();

/** Places for what was typed. Answers are remembered for a day, so the provider is asked as little as possible. */
export async function suggestLocations(query: string, limit: number, signal?: AbortSignal): Promise<LocationSuggestion[]> {
  const key = `${limit}:${fold(query)}`;
  const hit = recent.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.results;
  const results = await provider.search(query, limit, signal);
  recent.delete(key);
  recent.set(key, { at: Date.now(), results });
  if (recent.size > CACHE_MAX) recent.delete(recent.keys().next().value!);
  return results;
}

export const locationProviderName = () => provider.name;

/** Swaps the provider (tests use a fake; another service can be plugged in the same way). */
export function setLocationSearchProvider(next: LocationSearchProvider): void {
  provider = next;
  recent.clear();
}
