import type { GeneratedDescription, KnowledgeBlock } from '@/lib/api/knowledge';
import { parseInline, safeHref, type InlineToken } from './inline';

/**
 * Between what is stored (blocks with inline markers — never HTML) and what the description editor
 * works with (a ProseMirror document as JSON). Pure functions without the editor itself, unit-tested:
 * a description that is opened and saved unchanged is stored exactly as it was.
 */
export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}
export interface DocNode {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

const block = (fields: Partial<KnowledgeBlock> & Pick<KnowledgeBlock, 'type'>): KnowledgeBlock => ({
  text: '',
  level: 2,
  ordered: false,
  items: [],
  cite: '',
  url: '',
  alt: '',
  caption: '',
  rows: [],
  ...fields,
});

/** Generated text as stored blocks: plain words, so nothing in them is read as a marker. */
export const generatedBlocks = (blocks: GeneratedDescription['blocks']): KnowledgeBlock[] => blocks.map((b) => block({ type: b.type, text: b.type === 'heading' ? b.text : escapeText(b.text), items: b.items.map(escapeText) }));

// ------------------------------------------------------------------------------------ stored → editor

function fromTokens(tokens: InlineToken[], marks: DocMark[] = []): DocNode[] {
  return tokens.flatMap((t): DocNode[] => {
    if (t.kind === 'bold' || t.kind === 'italic') return fromTokens(t.children, [...marks, { type: t.kind }]);
    if (t.kind === 'link') return fromTokens(t.children, [...marks, { type: 'link', attrs: { href: t.href } }]);
    return t.text.split('\n').flatMap((line, i): DocNode[] => [...(i ? [{ type: 'hardBreak' }] : []), ...(line ? [{ type: 'text', text: line, ...(marks.length ? { marks } : {}) }] : [])]);
  });
}

const paragraph = (text: string): DocNode => {
  const content = fromTokens(parseInline(text));
  return { type: 'paragraph', ...(content.length ? { content } : {}) };
};

export function blocksToDoc(blocks: KnowledgeBlock[]): DocNode {
  const content = blocks.map((b): DocNode => {
    switch (b.type) {
      case 'heading':
        return { type: 'heading', attrs: { level: b.level }, ...(b.text ? { content: [{ type: 'text', text: b.text }] } : {}) };
      case 'list':
        return { type: b.ordered ? 'orderedList' : 'bulletList', content: (b.items.length ? b.items : ['']).map((item) => ({ type: 'listItem', content: [paragraph(item)] })) };
      case 'quote':
        return { type: 'blockquote', attrs: { cite: b.cite }, content: b.text.split('\n').map(paragraph) };
      case 'image':
      case 'table':
        // Pictures and tables from before are kept as they are: shown, movable, removable.
        return { type: 'savedBlock', attrs: { block: b } };
      default:
        return paragraph(b.text);
    }
  });
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

// ------------------------------------------------------------------------------------ editor → stored

const escapeText = (text: string) => text.replace(/[*[\]]|\\(?=[*[\]\\])/g, '\\$&');
const hrefOf = (n: DocNode) => String(n.marks?.find((m) => m.type === 'link')?.attrs?.href ?? '');
const has = (n: DocNode, type: string) => Boolean(n.marks?.some((m) => m.type === type));

/** Wraps text in markers, leaving spaces at its edges outside them ("bold " → "**bold** "). */
function wrap(text: string, before: string, after: string): string {
  const inner = text.trim();
  if (!inner) return text;
  const lead = text.slice(0, text.indexOf(inner));
  return lead + before + inner + after + text.slice(lead.length + inner.length);
}

/** Neighbouring pieces that agree on something, together. */
function runs<T>(nodes: DocNode[], of: (n: DocNode) => T): Array<{ value: T; nodes: DocNode[] }> {
  const out: Array<{ value: T; nodes: DocNode[] }> = [];
  for (const n of nodes) {
    const value = of(n);
    const last = out[out.length - 1];
    if (last && last.value === value) last.nodes.push(n);
    else out.push({ value, nodes: [n] });
  }
  return out;
}

/** Links hold bold, bold holds italic — one fixed nesting, which is what parseInline reads back. */
export function inlineToText(nodes: DocNode[] = []): string {
  const plain = (n: DocNode) => (n.type === 'hardBreak' ? '\n' : escapeText(n.text ?? ''));
  const italics = (list: DocNode[]) => runs(list, (n) => has(n, 'italic')).map((r) => (r.value ? wrap(r.nodes.map(plain).join(''), '*', '*') : r.nodes.map(plain).join(''))).join('');
  const bolds = (list: DocNode[]) => runs(list, (n) => has(n, 'bold')).map((r) => (r.value ? wrap(italics(r.nodes), '**', '**') : italics(r.nodes))).join('');
  return runs(nodes, hrefOf)
    .map((r) => {
      const text = bolds(r.nodes);
      const href = r.value ? safeHref(r.value) : null;
      return href ? wrap(text, '[', `](${href.replace(/[()*\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)})`) : text;
    })
    .join('')
    .trim();
}

const rawText = (n: DocNode): string => (n.type === 'hardBreak' ? ' ' : (n.text ?? '') + (n.content ?? []).map(rawText).join(''));

export function docToBlocks(doc: DocNode): KnowledgeBlock[] {
  return (doc.content ?? []).flatMap((n): KnowledgeBlock[] => {
    switch (n.type) {
      case 'heading': {
        const text = rawText(n).trim();
        return text ? [block({ type: 'heading', text, level: n.attrs?.level === 3 ? 3 : 2 })] : [];
      }
      case 'bulletList':
      case 'orderedList': {
        const items = (n.content ?? []).map((li) => (li.content ?? []).map((p) => inlineToText(p.content)).join(' ').replace(/\n/g, ' ').trim()).filter(Boolean);
        return items.length ? [block({ type: 'list', ordered: n.type === 'orderedList', items })] : [];
      }
      case 'blockquote': {
        const text = (n.content ?? []).map((p) => inlineToText(p.content)).join('\n').trim();
        return text ? [block({ type: 'quote', text, cite: String(n.attrs?.cite ?? '') })] : [];
      }
      case 'savedBlock':
        return n.attrs?.block ? [block(n.attrs.block as KnowledgeBlock)] : [];
      default: {
        const text = inlineToText(n.content);
        return text ? [block({ type: 'paragraph', text })] : [];
      }
    }
  });
}
