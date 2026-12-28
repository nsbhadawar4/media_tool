'use client';

import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'id'> {
  id: string;
  label: string;
  icon: ReactNode;
  /** Field-level validation message, shown under the input and wired up for screen readers. */
  error?: string;
}

/**
 * The single input style shared by the login and signup forms, so the two pages cannot
 * drift apart. A password field gets a show/hide toggle automatically.
 */
export function AuthField({ id, label, icon, error, type = 'text', required, ...rest }: AuthFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const inputType = isPassword && revealed ? 'text' : type;

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-foreground-soft">
        {label}
        {required && <span aria-hidden className="ml-0.5 text-danger">*</span>}
      </label>
      <div className="group relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted transition-colors duration-200 group-focus-within:text-accent">{icon}</span>
        <input
          id={id}
          type={inputType}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`min-h-11 w-full rounded-xl border bg-surface-elevated py-2.5 pl-9 text-sm text-foreground outline-none placeholder:text-muted/60 hover:border-border-strong focus-glow disabled:cursor-not-allowed disabled:opacity-60 ${
            isPassword ? 'pr-11' : 'pr-3'
          } ${
            error
              ? 'anim-shake border-danger/70'
              : 'border-border'
          }`}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            aria-label={revealed ? 'Hide password' : 'Show password'}
            aria-pressed={revealed}
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} className="anim-rise mt-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
