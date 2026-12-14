'use client';

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { LogOut, type LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';
import { useLeaveGuard } from './useLeaveGuard';

export interface GameLeaveConfig {
  /** Ask "Are you sure you want to quit the game?" first. Off when there is nothing to lose. */
  confirm: boolean;
  /** Runs when the player really quits, before navigating away (clears a saved session). */
  onLeave?: () => void;
  /** Runs when the dialog opens: pause the game, so nothing is lost while the player decides. */
  onAsk?: () => void;
}

const LeaveContext = createContext<(() => void) | null>(null);

export interface GameConfirmDialogProps {
  icon: LucideIcon;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * A game's confirmation dialog (quit, restart, …): a light panel that fades and rises in over a
 * lightly dimmed page. The safe choice (Cancel) has focus; Escape or the backdrop cancels. Clicks
 * never reach the game behind it. Rendered into <body>, so no transformed ancestor can trap it.
 */
export function GameConfirmDialog({ icon: Icon, title, message, confirmLabel, cancelLabel = 'Cancel', onCancel, onConfirm }: GameConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const quitRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus(); // the safe choice gets focus
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
    } else if (e.key === 'Tab') {
      // Keep focus inside the dialog: two buttons, so Tab simply swaps between them.
      e.preventDefault();
      (document.activeElement === cancelRef.current ? quitRef : cancelRef).current?.focus();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
      <div aria-hidden className="quit-overlay absolute inset-0 bg-black/40 backdrop-blur-[3px]" onClick={onCancel} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="quit-panel relative w-full max-w-sm rounded-3xl border border-border bg-surface-elevated p-6 text-center shadow-pop"
      >
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-500">
          <Icon className="h-6 w-6" strokeWidth={1.9} />
        </span>
        <h2 id={titleId} className="text-balance text-lg font-semibold tracking-tight text-foreground">
          {title}
        </h2>
        <p id={descId} className="mt-1.5 text-sm text-muted">
          {message}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-full border border-border-strong bg-surface text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-surface-hover active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {cancelLabel}
          </button>
          <button
            ref={quitRef}
            type="button"
            onClick={onConfirm}
            className="min-h-11 rounded-full bg-rose-500 text-sm font-semibold text-white transition-colors duration-150 hover:bg-rose-600 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function QuitDialog({ onCancel, onQuit }: { onCancel: () => void; onQuit: () => void }) {
  return (
    <GameConfirmDialog
      icon={LogOut}
      title="Are you sure you want to quit the game?"
      message="Your current game progress will be lost if you quit."
      confirmLabel="Quit game"
      onCancel={onCancel}
      onConfirm={onQuit}
    />
  );
}

/**
 * Every way out of a running game — its own Back / EXIT buttons, the sidebar and any other in-app
 * link, the account menu, the browser's Back button — asks first (see useLeaveGuard), so a game in
 * progress is never abandoned by accident. Its saved session is cleared only when the player
 * confirms; reloads and tab closes get the browser's own prompt and keep the session.
 */
export function GameLeaveProvider({ leave, children }: { leave?: GameLeaveConfig; children: ReactNode }) {
  const router = useNavigationRouter();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  /** Where QUIT GAME goes: /games for EXIT and Back, or the place the player was heading to. */
  const destination = useRef<string | null>(null);
  const active = !!leave?.confirm;
  const onAsk = leave?.onAsk;

  const ask = useCallback(
    (href: string | null) => {
      trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      destination.current = href;
      onAsk?.();
      setOpen(true);
    },
    [onAsk],
  );

  const release = useLeaveGuard(active, ask);

  const quit = useCallback(() => {
    leave?.onLeave?.();
    const href = destination.current ?? '/games';
    destination.current = null;
    release(); // let this one navigation through
    router.push(href); // client-side navigation: no browser reload
  }, [leave, release, router]);

  const request = useCallback(() => {
    if (active) ask(null);
    else quit();
  }, [active, ask, quit]);

  const cancel = useCallback(() => {
    setOpen(false);
    // Hand focus back to whatever opened the dialog (normally the EXIT button).
    requestAnimationFrame(() => trigger.current?.focus());
  }, []);

  return (
    <LeaveContext.Provider value={request}>
      {children}
      {open && (
        <QuitDialog
          onCancel={cancel}
          onQuit={() => {
            setOpen(false);
            quit();
          }}
        />
      )}
    </LeaveContext.Provider>
  );
}

/** Returns the function to call to leave the game (asks first when the game needs it). */
export function useGameLeave(): () => void {
  const ctx = useContext(LeaveContext);
  const router = useNavigationRouter();
  return ctx ?? (() => router.push('/games'));
}

/** The header EXIT button: a quiet secondary action with a small red accent. */
export function GameExitButton({ className }: { className?: string }) {
  const leave = useGameLeave();
  return (
    <button
      type="button"
      onClick={leave}
      aria-label="Exit game"
      className={cn(
        'inline-flex min-h-11 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold tracking-[0.14em] text-rose-600 transition-colors duration-200 hover:border-rose-300 hover:bg-rose-100 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400',
        className,
      )}
    >
      EXIT
    </button>
  );
}
