/**
 * The inline emphasis Knowledge Hub articles use inside a block's text: **bold**, *italic* and
 * [text](https://link). Parsed into tokens that the site's own components render — never into HTML —
 * so an article can never inject markup. A link is kept only when it is http(s) or a path on this
 * site; anything else (javascript:, data:, …) is rendered as plain text.
 *
 * A backslash keeps a marker as plain text: \* \[ \] \\ (the description editor writes these).
 *
 * A pure module (no React), so it is unit-tested and shared by the admin preview and the public page.
 */
export type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; children: InlineToken[] }
  | { kind: 'italic'; children: InlineToken[] }
  | { kind: 'link'; href: string; children: InlineToken[] };

/** A link target that is safe to put in an href: http(s) URL or a same-site path (not "//host"). */
export function safeHref(raw: string): string | null {
  const href = raw.trim();
  // A same-site path — but not `//host` or `/\host`, which browsers treat as another site.
  if (/^\/(?![/\\])/.test(href) && !href.includes('\\')) return href;
  try {
    const u = new URL(href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Escaped characters stand aside (as private-use characters) while the markers are read. */
const ESCAPABLE = '*[]\\';
const protect = (text: string) => text.replace(/\\([*[\]\\])/g, (_all, c: string) => String.fromCharCode(0xe000 + ESCAPABLE.indexOf(c)));
const restore = (text: string) => text.replace(/[\ue000-\ue003]/g, (c) => ESCAPABLE[c.charCodeAt(0) - 0xe000]);

// Bold may hold italic (**a *b* c**, ***both***) and a lone "*" between spaces.
const PATTERN = /\*\*((?:[^*]|\*[^*\s][^*]*\*|\*(?=\s))+?)\*\*|\*([^*\s][^*]*?)\*|\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;

export function parseInline(source: string, depth = 0): InlineToken[] {
  const text = depth === 0 ? protect(source) : source;
  const out: InlineToken[] = [];
  let last = 0;
  const push = (raw: string) => {
    if (!raw) return;
    const t = restore(raw);
    const prev = out[out.length - 1];
    if (prev?.kind === 'text') prev.text += t;
    else out.push({ kind: 'text', text: t });
  };
  if (depth > 3) return [{ kind: 'text', text: restore(text) }];
  for (const m of text.matchAll(PATTERN)) {
    const index = m.index ?? 0;
    push(text.slice(last, index));
    if (m[1] !== undefined) out.push({ kind: 'bold', children: parseInline(m[1], depth + 1) });
    else if (m[2] !== undefined) out.push({ kind: 'italic', children: parseInline(m[2], depth + 1) });
    else {
      const href = safeHref(restore(m[4]));
      if (href) out.push({ kind: 'link', href, children: parseInline(m[3], depth + 1) });
      else push(m[3]);
    }
    last = index + m[0].length;
  }
  push(text.slice(last));
  return out;
}

/** The text without any markers — for excerpts, alt text and search. */
export function plainInline(text: string): string {
  const flat = (tokens: InlineToken[]): string => tokens.map((t) => (t.kind === 'text' ? t.text : flat(t.children))).join('');
  return flat(parseInline(text));
}
