'use client';

import { useState } from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Blockquote } from '@tiptap/extension-blockquote';
import { Heading } from '@tiptap/extension-heading';
import { ListItem } from '@tiptap/extension-list';
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Pilcrow, Quote, Redo2, Undo2 } from 'lucide-react';
import type { KnowledgeBlock } from '@/lib/api/knowledge';
import { resolveAssetUrl } from '@/lib/api/client';
import { safeHref } from '@/lib/knowledge/inline';
import { blocksToDoc, docToBlocks, type DocNode } from '@/lib/knowledge/richText';
import { cn } from '@/utils/cn';

/** A picture or table an article already has: shown and kept as it is, removable, not editable here. */
const SavedBlock = Node.create({
  name: 'savedBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      block: {
        default: null,
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute('data-block') ?? 'null') as unknown;
          } catch {
            return null;
          }
        },
        renderHTML: (attrs) => ({ 'data-block': JSON.stringify(attrs.block) }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-block]' }],
  renderHTML({ node, HTMLAttributes }) {
    const b = node.attrs.block as KnowledgeBlock | null;
    const attrs = mergeAttributes(HTMLAttributes, { class: 'knowledge-saved-block' });
    if (b?.type === 'image' && b.url) return ['div', attrs, ['img', { src: resolveAssetUrl(b.url), alt: b.alt }], ['span', {}, b.caption || 'Picture']];
    return ['div', attrs, ['span', {}, b?.type === 'table' ? `Table · ${b.rows.length} rows` : 'Picture']];
  },
});

// Only what an article can store: plain headings, one-level lists, quotes made of paragraphs.
const EXTENSIONS = [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    listItem: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    underline: false,
    link: { openOnClick: false, defaultProtocol: 'https', isAllowedUri: (url) => safeHref(/^[\w-]+(\.[\w-]+)+/.test(url) ? `https://${url}` : url) !== null },
  }),
  Heading.extend({ marks: '' }).configure({ levels: [2, 3] }),
  Blockquote.extend({ content: 'paragraph+', addAttributes: () => ({ cite: { default: '' } }) }),
  ListItem.extend({ content: 'paragraph' }),
  SavedBlock,
];

/**
 * The article's description: one writing area with a small toolbar (paragraph, headings, bold, italic,
 * lists, quote, link). It reads and writes the stored blocks (lib/knowledge/richText) — no HTML is kept.
 */
export function DescriptionEditor({ id, initial, onChange, invalid, labelledBy }: { id: string; initial: KnowledgeBlock[]; onChange: (blocks: KnowledgeBlock[]) => void; invalid?: boolean; labelledBy: string }) {
  const editor = useEditor({
    extensions: EXTENSIONS,
    content: blocksToDoc(initial),
    // Rendered in the browser only: the server has no editor to match.
    immediatelyRender: false,
    editorProps: { attributes: { id, role: 'textbox', 'aria-multiline': 'true', 'aria-labelledby': labelledBy, class: 'knowledge-editor' } },
    onUpdate: ({ editor: e }) => onChange(docToBlocks(e.getJSON() as DocNode)),
  });

  return (
    <div className={cn('rounded-xl border bg-surface-elevated transition focus-within:border-accent/50!', invalid ? 'border-danger!' : 'border-border')}>
      {editor ? <Toolbar editor={editor} /> : <div className="h-11 border-b border-border" />}
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [link, setLink] = useState<string | null>(null);
  const [linkError, setLinkError] = useState(false);
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      bullets: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
      link: e.isActive('link'),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  const plain = !on.h2 && !on.h3 && !on.bullets && !on.numbers && !on.quote;

  const applyLink = () => {
    const raw = (link ?? '').trim();
    const href = safeHref(/^[a-z]+:|^\//i.test(raw) ? raw : `https://${raw}`);
    if (!raw || !href) return setLinkError(true);
    if (editor.state.selection.empty && !on.link) {
      run().insertContent({ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else run().extendMarkRange('link').setLink({ href }).run();
    setLink(null);
  };

  return (
    <div className="sticky -top-6 z-10 rounded-t-xl lg:-top-8 border-b border-border bg-surface-elevated">
      <div role="toolbar" aria-label="Text formatting" className="flex flex-wrap items-center gap-0.5 p-1.5">
        <Tool label="Paragraph" active={plain} onClick={() => run().clearNodes().run()}>
          <Pilcrow className="h-4 w-4" />
        </Tool>
        <Tool label="Heading" active={on.h2} onClick={() => run().toggleHeading({ level: 2 }).run()}>
          <Heading2 className="h-4 w-4" />
        </Tool>
        <Tool label="Small heading" active={on.h3} onClick={() => run().toggleHeading({ level: 3 }).run()}>
          <Heading3 className="h-4 w-4" />
        </Tool>
        <Divider />
        <Tool label="Bold" active={on.bold} onClick={() => run().toggleBold().run()}>
          <Bold className="h-4 w-4" />
        </Tool>
        <Tool label="Italic" active={on.italic} onClick={() => run().toggleItalic().run()}>
          <Italic className="h-4 w-4" />
        </Tool>
        <Tool label="Link" active={on.link || link !== null} onClick={() => (setLinkError(false), setLink(link === null ? String(editor.getAttributes('link').href ?? '') : null))}>
          <Link2 className="h-4 w-4" />
        </Tool>
        <Divider />
        <Tool label="Bullet list" active={on.bullets} onClick={() => run().toggleBulletList().run()}>
          <List className="h-4 w-4" />
        </Tool>
        <Tool label="Numbered list" active={on.numbers} onClick={() => run().toggleOrderedList().run()}>
          <ListOrdered className="h-4 w-4" />
        </Tool>
        <Tool label="Quote" active={on.quote} onClick={() => run().toggleBlockquote().run()}>
          <Quote className="h-4 w-4" />
        </Tool>
        <Divider />
        <Tool label="Undo" disabled={!on.undo} onClick={() => run().undo().run()}>
          <Undo2 className="h-4 w-4" />
        </Tool>
        <Tool label="Redo" disabled={!on.redo} onClick={() => run().redo().run()}>
          <Redo2 className="h-4 w-4" />
        </Tool>
      </div>
      {link !== null && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-2 py-2">
          <input
            autoFocus
            type="url"
            aria-label="Link address"
            aria-invalid={linkError}
            value={link}
            onChange={(e) => (setLink(e.target.value), setLinkError(false))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              } else if (e.key === 'Escape') setLink(null);
            }}
            placeholder="https://…"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus-glow aria-[invalid=true]:border-danger!"
          />
          <button type="button" onClick={applyLink} className="h-9 rounded-lg bg-accent/15 px-3 text-sm font-medium text-foreground hover:bg-accent/25">
            Apply
          </button>
          {on.link && (
            <button type="button" onClick={() => (run().extendMarkRange('link').unsetLink().run(), setLink(null))} className="h-9 rounded-lg px-3 text-sm font-medium text-danger hover:bg-danger/10">
              Remove link
            </button>
          )}
          {linkError && <p role="alert" className="w-full text-xs font-medium text-danger">Enter a full link, for example https://example.com</p>}
        </div>
      )}
    </div>
  );
}

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px bg-border" />;

function Tool({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      // Keeps the text selection while a button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn('flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-35', active ? 'bg-accent/15 text-foreground' : 'text-foreground-soft hover:bg-surface-hover hover:text-foreground')}
    >
      {children}
    </button>
  );
}
