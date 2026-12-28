'use client';

import { useEffect, useRef, useState } from 'react';
import { Languages, Loader2 } from 'lucide-react';
import { knowledgeApi } from '@/lib/api/knowledge';
import { isHindi } from '@/lib/knowledge/editor';
import { useToast } from '@/lib/toast/ToastContext';

type Language = 'hi' | 'en';
const NAME: Record<Language, string> = { hi: 'Hindi', en: 'English' };

/**
 * Under a description field: puts its text into the other language, Hindi or English. The field
 * holds one language at a time, and what is in it is what gets saved. Going back to a text that was
 * just translated brings back exactly what was there, without asking the AI again.
 */
export function TranslateButton({ value, onChange, maxLength, disabled }: { value: string; onChange: (text: string) => void; maxLength: number; disabled?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [pair, setPair] = useState<Record<Language, string> | null>(null);
  // The answer comes seconds later: it goes to the field as it is then, and only if it still holds the text that was sent.
  const latest = useRef<{ value: string; onChange: (text: string) => void } | null>(null);
  useEffect(() => {
    latest.current = { value, onChange };
  }, [value, onChange]);
  useEffect(() => () => void (latest.current = null), []);

  if (!/\p{L}/u.test(value)) return null;
  const from: Language = isHindi([{ text: value, items: [] }]) ? 'hi' : 'en';
  const to: Language = from === 'hi' ? 'en' : 'hi';

  const translate = async () => {
    if (pair && pair[from] === value) return onChange(pair[to]);
    setBusy(true);
    try {
      const { data } = await knowledgeApi.translateText(value, to);
      if (!latest.current) return;
      if (latest.current.value !== value) return toast.error('The text changed while it was being translated. Translate it again.');
      if (data.text.length > maxLength) return toast.error(`The ${NAME[to]} text is ${data.text.length} characters long and this field holds ${maxLength}. Shorten the description, then translate again.`);
      setPair({ [from]: value, [to]: data.text } as Record<Language, string>);
      latest.current.onChange(data.text);
      if (data.differences.length) toast.error(`Translated, but check these against the original: ${data.differences.slice(0, 6).join(', ')}.`);
      else toast.success(`Translated to ${NAME[to]}. Read it through, then save.`);
    } catch (err) {
      if (latest.current) toast.error(err instanceof Error && err.message ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void translate()}
      disabled={disabled || busy}
      className="mt-1.5 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : <Languages aria-hidden className="h-3.5 w-3.5" />}
      {busy ? 'Translating…' : `Translate to ${NAME[to]}`}
    </button>
  );
}
