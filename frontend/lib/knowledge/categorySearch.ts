import type { CategoryOption } from '@/lib/api/knowledge';

/** Finding a category by a few letters. A pure module, unit-tested. */

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** "ind" starts "Indian"; "science" and "Scientists" share their stem. */
function wordMatch(typed: string, word: string): boolean {
  if (word.startsWith(typed)) return true;
  let shared = 0;
  while (shared < typed.length && typed[shared] === word[shared]) shared++;
  return shared >= 5 && typed.length - shared <= 2;
}

/**
 * The categories that match, best first: by the start of the name, then by any word of it, then by a
 * related word ("science" → Inventions & Discoveries). Names are never listed twice.
 */
export function searchCategories(options: CategoryOption[], query: string): CategoryOption[] {
  const seen = new Set<string>();
  const unique = options.filter((o) => {
    const key = o.name.trim().toLowerCase();
    return !seen.has(key) && Boolean(seen.add(key));
  });
  const typed = words(query);
  if (!typed.length) return unique;
  const text = query.trim().toLowerCase();
  const rank = (o: CategoryOption): number => {
    const name = words(o.name);
    if (o.name.toLowerCase() === text) return 0;
    if (o.name.toLowerCase().startsWith(text)) return 1;
    if (typed.every((t) => name.some((w) => w.startsWith(t)))) return 2;
    if (typed.every((t) => name.some((w) => wordMatch(t, w)))) return 3;
    if (text.length >= 3 && o.name.toLowerCase().includes(text)) return 4;
    if (typed.every((t) => t.length >= 3 && [...name, ...words(o.keywords)].some((w) => wordMatch(t, w)))) return 5;
    return -1;
  };
  return unique
    .map((option, i) => ({ option, i, rank: rank(option) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.option);
}
