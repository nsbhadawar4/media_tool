'use client';

import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Bold, Heading2, ImagePlus, Italic, Link2, List, ListOrdered, Loader2, Pilcrow, Plus, Quote, Table2, Trash2, Upload, X } from 'lucide-react';
import { emptyBlock, knowledgeApi, type KnowledgeBlock, type KnowledgeBlockType } from '@/lib/api/knowledge';
import { resolveAssetUrl } from '@/lib/api/client';
import { validImageUrl, wrapSelection } from '@/lib/knowledge/editor';
import { Input } from '@/components/ui/Input';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/utils/cn';

const BLOCKS: Array<{
  type: KnowledgeBlockType;
  label: string;
  icon: typeof Pilcrow;
  hint: string;
}> = [
  {
    type: 'paragraph',
    label: 'Paragraph',
    icon: Pilcrow,
    hint: 'Text with bold, italic and links',
  },
  {
    type: 'heading',
    label: 'Heading',
    icon: Heading2,
    hint: 'A section title',
  },
  { type: 'list', label: 'List', icon: List, hint: 'Bulleted or numbered' },
  {
    type: 'quote',
    label: 'Quote',
    icon: Quote,
    hint: 'A quotation and who said it',
  },
  {
    type: 'image',
    label: 'Image',
    icon: ImagePlus,
    hint: 'A picture with a caption',
  },
  { type: 'table', label: 'Table', icon: Table2, hint: 'Rows and columns' },
];

const LABEL: Record<KnowledgeBlockType, string> = {
  paragraph: 'Paragraph',
  heading: 'Heading',
  list: 'List',
  quote: 'Quote',
  image: 'Image',
  table: 'Table',
};

/**
 * The article body as blocks — paragraphs, headings, lists, quotes, images and tables — each movable
 * and removable. Simple on purpose: an administrator writes, the site handles the look.
 */
type BlocksUpdate = (current: KnowledgeBlock[]) => KnowledgeBlock[];

export function BlockEditor({ blocks, onChange, error, notify }: { blocks: KnowledgeBlock[]; onChange: (update: BlocksUpdate) => void; error?: string; notify: (message: string, kind?: 'error') => void }) {
  // Every change is applied to the latest blocks and finds its block by key, not by position — so an
  // image upload that finishes after other edits (or after blocks were moved / removed) changes only
  // its own block and loses nothing typed meanwhile.
  const keyOf = (b: KnowledgeBlock, i: number) => b.key ?? `idx-${i}`;
  const patch = (key: string, update: (b: KnowledgeBlock) => KnowledgeBlock) => onChange((cur) => cur.map((x, i) => (keyOf(x, i) === key ? update(x) : x)));
  const insertAfter = (key: string | null, type: KnowledgeBlockType) =>
    onChange((cur) => {
      const at = key === null ? cur.length : cur.findIndex((x, i) => keyOf(x, i) === key) + 1;
      return [...cur.slice(0, at), emptyBlock(type), ...cur.slice(at)];
    });
  const remove = (key: string) => onChange((cur) => cur.filter((x, i) => keyOf(x, i) !== key));
  const move = (key: string, d: -1 | 1) =>
    onChange((cur) => {
      const i = cur.findIndex((x, j) => keyOf(x, j) === key);
      const j = i + d;
      if (i < 0 || j < 0 || j >= cur.length) return cur;
      const next = [...cur];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      {blocks.length === 0 && <p className="rounded-xl border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted">No content yet — add a paragraph to start writing.</p>}
      {blocks.map((b, i) => {
        const key = keyOf(b, i);
        return (
          <div key={key} className="group rounded-2xl border border-border bg-surface-elevated/60 p-3 transition-colors focus-within:border-accent/40 sm:p-4">
            <div className="mb-2 flex items-center gap-2">
              <span className="rounded-md bg-surface-hover px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{LABEL[b.type]}</span>
              {b.type === 'heading' && (
                <div className="flex rounded-lg border border-border p-0.5 text-xs">
                  {([2, 3] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => patch(key, (x) => ({ ...x, level: lvl }))}
                      className={cn('rounded-md px-2 py-0.5 font-medium', b.level === lvl ? 'bg-accent/15 text-foreground' : 'text-muted hover:text-foreground')}
                    >
                      {lvl === 2 ? 'Large' : 'Small'}
                    </button>
                  ))}
                </div>
              )}
              {b.type === 'list' && (
                <div className="flex rounded-lg border border-border p-0.5">
                  <button
                    type="button"
                    aria-label="Bulleted list"
                    aria-pressed={!b.ordered}
                    onClick={() => patch(key, (x) => ({ ...x, ordered: false }))}
                    className={cn('rounded-md p-1', !b.ordered ? 'bg-accent/15 text-foreground' : 'text-muted')}
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Numbered list"
                    aria-pressed={b.ordered}
                    onClick={() => patch(key, (x) => ({ ...x, ordered: true }))}
                    className={cn('rounded-md p-1', b.ordered ? 'bg-accent/15 text-foreground' : 'text-muted')}
                  >
                    <ListOrdered className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="ml-auto flex items-center gap-0.5 opacity-100 transition-opacity lg:opacity-60 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
                <IconButton label="Move up" onClick={() => move(key, -1)} disabled={i === 0}>
                  <ArrowUp className="h-4 w-4" />
                </IconButton>
                <IconButton label="Move down" onClick={() => move(key, 1)} disabled={i === blocks.length - 1}>
                  <ArrowDown className="h-4 w-4" />
                </IconButton>
                <IconButton label={`Remove ${LABEL[b.type].toLowerCase()}`} onClick={() => remove(key)}>
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
            </div>
            <BlockFields block={b} onChange={(nb) => patch(key, () => nb)} onPatch={(fields) => patch(key, (x) => ({ ...x, ...fields }))} notify={notify} />
            <AddBlock onAdd={(type) => insertAfter(key, type)} compact />
          </div>
        );
      })}
      <AddBlock onAdd={(type) => insertAfter(null, type)} />
    </div>
  );
}

function AddBlock({ onAdd, compact }: { onAdd: (type: KnowledgeBlockType) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  if (compact && !open) {
    return (
      <div className="-mb-1 mt-2 flex justify-center opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 py-0.5 text-[11px] font-medium text-muted hover:border-accent/50 hover:text-foreground"
        >
          <Plus className="h-3 w-3" /> Insert below
        </button>
      </div>
    );
  }
  return (
    <div className={cn('rounded-2xl', compact ? 'mt-3 border-t border-border pt-3' : 'border border-dashed border-border-strong p-3')}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-muted">{compact ? 'Insert below' : 'Add a block'}</p>
        {compact && (
          <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="text-muted hover:text-foreground">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {BLOCKS.map(({ type, label, icon: Icon, hint }) => (
          <button
            key={type}
            type="button"
            title={hint}
            onClick={() => (onAdd(type), setOpen(false))}
            className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-left text-sm font-medium text-foreground-soft transition-colors hover:border-accent/40 hover:bg-accent/5 hover:text-foreground"
          >
            <Icon aria-hidden className="h-4 w-4 shrink-0 text-accent-2" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A textarea with Bold / Italic / Link buttons that wrap the selection in the article's markers. */
export function RichTextarea({ value, onChange, rows = 4, placeholder, label }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrap = (before: string, after: string, placeholderText: string) => {
    const el = ref.current;
    if (!el) return;
    const r = wrapSelection(value, el.selectionStart, el.selectionEnd, before, after, placeholderText);
    onChange(r.value);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(r.start, r.end);
    });
  };
  const link = () => {
    const url = window.prompt('Link address (https://…)', 'https://');
    if (!url || !/^https?:\/\/\S+$/i.test(url.trim())) return;
    wrap('[', `](${url.trim()})`, 'link text');
  };
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-elevated focus-within:border-accent/50">
      <div className="flex items-center gap-0.5 border-b border-border bg-surface-hover/40 px-1.5 py-1">
        <ToolButton label="Bold" onClick={() => wrap('**', '**', 'bold text')}>
          <Bold className="h-3.5 w-3.5" />
        </ToolButton>
        <ToolButton label="Italic" onClick={() => wrap('*', '*', 'italic text')}>
          <Italic className="h-3.5 w-3.5" />
        </ToolButton>
        <ToolButton label="Link" onClick={link}>
          <Link2 className="h-3.5 w-3.5" />
        </ToolButton>
        <span className="ml-auto pr-1 text-[10px] text-subtle">**bold** · *italic* · [text](link)</span>
      </div>
      <textarea
        ref={ref}
        aria-label={label}
        value={value}
        maxLength={10000}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey)) return;
          if (e.key === 'b') {
            e.preventDefault();
            wrap('**', '**', 'bold text');
          } else if (e.key === 'i') {
            e.preventDefault();
            wrap('*', '*', 'italic text');
          }
        }}
        className="block w-full resize-y bg-transparent px-3.5 py-2.5 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted/70"
      />
    </div>
  );
}

function ToolButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex h-7 w-7 items-center justify-center rounded-md text-foreground-soft hover:bg-surface-hover hover:text-foreground"
    >
      {children}
    </button>
  );
}

function BlockFields({ block: b, onChange, onPatch, notify }: { block: KnowledgeBlock; onChange: (b: KnowledgeBlock) => void; onPatch: (fields: Partial<KnowledgeBlock>) => void; notify: (m: string, kind?: 'error') => void }) {
  switch (b.type) {
    case 'heading':
      return <Input aria-label="Heading" value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} placeholder="Section heading" className={b.level === 2 ? 'text-base font-semibold' : 'font-medium'} maxLength={200} />;
    case 'paragraph':
      return <RichTextarea label="Paragraph" value={b.text} onChange={(text) => onChange({ ...b, text })} rows={5} placeholder="Write here…" />;
    case 'quote':
      return (
        <div className="space-y-2">
          <RichTextarea label="Quote" value={b.text} onChange={(text) => onChange({ ...b, text })} rows={3} placeholder="The quotation" />
          <Input aria-label="Quoted person" value={b.cite} onChange={(e) => onChange({ ...b, cite: e.target.value })} placeholder="Who said it (optional)" maxLength={300} />
        </div>
      );
    case 'list':
      return (
        <div className="space-y-2">
          {b.items.map((item, j) => (
            <div key={j} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-right text-xs font-semibold text-muted">{b.ordered ? `${j + 1}.` : '•'}</span>
              <Input
                aria-label={`List item ${j + 1}`}
                maxLength={1000}
                value={item}
                onChange={(e) =>
                  onChange({
                    ...b,
                    items: b.items.map((x, k) => (k === j ? e.target.value : x)),
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onChange({
                      ...b,
                      items: [...b.items.slice(0, j + 1), '', ...b.items.slice(j + 1)],
                    });
                  }
                }}
                placeholder="List item"
                className="py-2"
              />
              <IconButton label={`Remove item ${j + 1}`} onClick={() => onChange({ ...b, items: b.items.filter((_, k) => k !== j) })} disabled={b.items.length === 1}>
                <X className="h-4 w-4" />
              </IconButton>
            </div>
          ))}
          <button type="button" onClick={() => onChange({ ...b, items: [...b.items, ''] })} className="ml-7 inline-flex items-center gap-1 text-xs font-medium text-accent-2 hover:underline">
            <Plus className="h-3.5 w-3.5" /> Add item
          </button>
        </div>
      );
    case 'image':
      return <ImageBlockFields block={b} onChange={onChange} onPatch={onPatch} notify={notify} />;
    case 'table':
      return <TableFields block={b} onChange={onChange} />;
    default:
      return null;
  }
}

function ImageBlockFields({ block: b, onChange, onPatch, notify }: { block: KnowledgeBlock; onChange: (b: KnowledgeBlock) => void; onPatch: (fields: Partial<KnowledgeBlock>) => void; notify: (m: string, kind?: 'error') => void }) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const res = await knowledgeApi.uploadImage(file);
      onPatch({ url: res.data.url });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-dashed border-border-strong bg-surface">
        {b.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- preview of an upload or link
          <img src={resolveAssetUrl(b.url)} alt="" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover" />
        ) : busy ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted" />
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()} className="flex flex-col items-center gap-1 text-xs font-medium text-muted hover:text-foreground">
            <Upload className="h-5 w-5" /> Upload image
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(e) => (e.target.files?.[0] && void upload(e.target.files[0]), (e.target.value = ''))} />
      </div>
      <div className="space-y-2">
        <Input aria-label="Image address" value={b.url} onChange={(e) => onChange({ ...b, url: e.target.value.trim() })} placeholder="…or paste an https:// image address" />
        {!validImageUrl(b.url) && <p className="text-xs text-danger">Use an uploaded image or a full https:// address.</p>}
        <Input aria-label="Alt text" value={b.alt} onChange={(e) => onChange({ ...b, alt: e.target.value })} placeholder="Alt text — what the picture shows" maxLength={300} />
        <Input aria-label="Caption" value={b.caption} onChange={(e) => onChange({ ...b, caption: e.target.value })} placeholder="Caption (optional)" maxLength={500} />
        <Input aria-label="Image credit" value={b.cite} onChange={(e) => onChange({ ...b, cite: e.target.value })} placeholder="Credit / licence (optional)" maxLength={300} />
        {b.url && (
          <button type="button" onClick={() => fileRef.current?.click()} className="text-xs font-medium text-accent-2 hover:underline" disabled={busy}>
            Replace with an upload
          </button>
        )}
      </div>
    </div>
  );
}

function TableFields({ block: b, onChange }: { block: KnowledgeBlock; onChange: (b: KnowledgeBlock) => void }) {
  const cols = Math.max(1, ...b.rows.map((r) => r.length));
  const rows = b.rows.length ? b.rows : [['']];
  const setCell = (r: number, c: number, v: string) =>
    onChange({
      ...b,
      rows: rows.map((row, i) => (i === r ? Array.from({ length: cols }, (_, j) => (j === c ? v : (row[j] ?? ''))) : row)),
    });
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[360px] border-separate border-spacing-1">
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {Array.from({ length: cols }, (_, c) => (
                  <td key={c}>
                    <input
                      aria-label={r === 0 ? `Header ${c + 1}` : `Row ${r} column ${c + 1}`}
                      maxLength={500}
                      value={row[c] ?? ''}
                      onChange={(e) => setCell(r, c, e.target.value)}
                      placeholder={r === 0 ? 'Header' : ''}
                      className={cn('h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm text-foreground outline-none focus-glow', r === 0 && 'font-semibold')}
                    />
                  </td>
                ))}
                <td className="w-8">
                  <IconButton label={`Remove row ${r + 1}`} onClick={() => onChange({ ...b, rows: rows.filter((_, i) => i !== r) })} disabled={rows.length <= 1}>
                    <X className="h-3.5 w-3.5" />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-3 text-xs font-medium">
        <button
          type="button"
          onClick={() =>
            onChange({
              ...b,
              rows: [...rows, Array.from({ length: cols }, () => '')],
            })
          }
          disabled={rows.length >= 50}
          className="text-accent-2 hover:underline disabled:opacity-40"
        >
          + Row
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({
              ...b,
              rows: rows.map((row) => [...Array.from({ length: cols }, (_, j) => row[j] ?? ''), '']),
            })
          }
          disabled={cols >= 8}
          className="text-accent-2 hover:underline disabled:opacity-40"
        >
          + Column
        </button>
        <button type="button" onClick={() => onChange({ ...b, rows: rows.map((row) => row.slice(0, cols - 1)) })} disabled={cols <= 1} className="text-muted hover:text-foreground disabled:opacity-40">
          − Column
        </button>
        <span className="text-subtle">The first row is the header.</span>
      </div>
    </div>
  );
}
