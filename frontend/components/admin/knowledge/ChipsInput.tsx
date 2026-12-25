'use client';

import { useState } from 'react';
import { X } from 'lucide-react';

/** A list of short values (people, tags) typed one by one: Enter or comma adds, Backspace removes the last. */
export function ChipsInput({ id, values, onChange, placeholder, max, maxLength, prefix }: { id?: string; values: string[]; onChange: (v: string[]) => void; placeholder: string; max: number; maxLength: number; prefix?: string }) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim().slice(0, maxLength))
      .filter(Boolean);
    if (!parts.length) return;
    const seen = new Set(values.map((v) => v.toLowerCase()));
    const next = [...values];
    for (const p of parts) {
      if (seen.has(p.toLowerCase()) || next.length >= max) continue;
      next.push(p);
      seen.add(p.toLowerCase());
    }
    onChange(next);
    setDraft('');
  };
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-2 py-1.5 transition focus-within:border-accent/50 hover:border-border-strong">
      {values.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-lg bg-accent/10 py-1 pl-2.5 pr-1 text-xs font-medium text-foreground">
          {prefix}
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-surface-hover hover:text-foreground">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1));
        }}
        onBlur={() => add(draft)}
        placeholder={values.length >= max ? `Up to ${max}` : placeholder}
        disabled={values.length >= max}
        className="h-8 min-w-[140px] flex-1 bg-transparent px-1.5 text-sm text-foreground outline-none placeholder:text-muted/70"
      />
    </div>
  );
}
