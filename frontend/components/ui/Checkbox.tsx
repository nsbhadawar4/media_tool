'use client';

import { useEffect, useRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'onChange' | 'size'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Some, but not all, of what this box stands for is selected: shows a dash. Ignored while `checked`. */
  indeterminate?: boolean;
  /** Classes for the box's wrapper (its position in a row). */
  className?: string;
}

const MARK =
  'pointer-events-none absolute inset-0 h-full w-full fill-none stroke-accent-foreground stroke-[2.5] [stroke-dasharray:1] [stroke-linecap:round] [stroke-linejoin:round] transition-[stroke-dashoffset,opacity] duration-200 ease-out motion-reduce:transition-none';
const DRAWN = 'opacity-100 [stroke-dashoffset:0]';
const UNDRAWN = 'opacity-0 [stroke-dashoffset:1]';

/**
 * The app's checkbox. Drawn by us rather than by the browser, whose own box follows the computer's dark
 * mode and turned black on light pages. A real input lies invisibly on top, a little larger than the box
 * so it is easy to hit: keyboard, labels and screen readers work as with any checkbox.
 */
export function Checkbox({ checked, onChange, indeterminate = false, className, disabled, ...props }: CheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);
  const partial = indeterminate && !checked;
  // Only settable from script. The browser clears it on every click, so it is put back after each render.
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partial;
  });

  return (
    <span className={cn('relative inline-flex h-[18px] w-[18px] shrink-0 align-middle', disabled && 'opacity-40', className)}>
      <input
        {...props}
        ref={ref}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute -inset-2 z-10 m-0 h-[34px] w-[34px] cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 rounded-[5px] border-[1.5px] transition-[background-color,border-color,scale] duration-150 ease-out motion-reduce:transition-none',
          'peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface peer-enabled:peer-active:scale-90',
          // `!`: globals.css gives every element the border colour, outside Tailwind's layers.
          checked || partial ? 'border-accent! bg-accent' : 'border-subtle/60! bg-surface peer-enabled:peer-hover:border-accent! peer-enabled:peer-hover:bg-accent/10',
        )}
      />
      <svg aria-hidden viewBox="0 0 18 18" className={cn(MARK, checked ? DRAWN : UNDRAWN)}>
        <path pathLength={1} d="M4.75 9.25 7.75 12.25 13.25 6" />
      </svg>
      <svg aria-hidden viewBox="0 0 18 18" className={cn(MARK, partial ? DRAWN : UNDRAWN)}>
        <path pathLength={1} d="M5 9H13" />
      </svg>
    </span>
  );
}
