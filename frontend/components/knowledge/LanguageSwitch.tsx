import { cn } from '@/utils/cn';

export type ArticleLanguage = 'en' | 'hi';

const LANGUAGES: ReadonlyArray<{ value: ArticleLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
];

/** English | हिन्दी, for an article written in both. */
export function LanguageSwitch({ value, onChange, disabled, className }: { value: ArticleLanguage; onChange: (v: ArticleLanguage) => void; disabled?: boolean; className?: string }) {
  return (
    <div role="group" aria-label="Description language" className={cn('inline-flex rounded-xl border border-border bg-surface p-1', className)}>
      {LANGUAGES.map((l) => (
        <button
          key={l.value}
          type="button"
          lang={l.value}
          aria-pressed={value === l.value}
          disabled={disabled}
          onClick={() => onChange(l.value)}
          className={cn('h-8 rounded-lg px-3.5 text-[13px] font-medium transition-colors disabled:cursor-wait disabled:opacity-60', value === l.value ? 'bg-accent/20 text-foreground' : 'text-muted hover:bg-surface-hover hover:text-foreground')}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
