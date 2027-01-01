'use client';

import { useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api/client';
import { ageProblem } from '@/lib/auth/age';
import { useAuth } from '@/lib/auth/AuthContext';
import { AgeField } from './AgeField';
import { FormAlert, SubmitButton } from './FormFeedback';

/**
 * Asks an account that has no age for it, once: accounts from before it was part of signup, and new
 * Google accounts. The server stores it and decides what the account can open.
 */
export function AgeStep() {
  const { setAge, refresh } = useAuth();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const problem = ageProblem(value);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await setAge(Number(value));
    } catch (err) {
      // Already saved, in another tab: carry on with the account as it is.
      if (err instanceof ApiError && err.status === 409) return void refresh();
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="anim-rise mx-auto mt-8 flex w-full max-w-[500px] flex-col gap-4 rounded-3xl border border-border bg-surface p-6 text-left sm:p-7">
      <AgeField
        id="account-age"
        value={value}
        onChange={(next) => {
          setValue(next);
          setError(undefined);
        }}
        error={error}
        disabled={busy}
      />
      <FormAlert>{formError}</FormAlert>
      <SubmitButton busy={busy} idle="Continue" busyLabel="Saving…" />
      <p className="text-center text-[11px] text-muted">Your age is private. Please check it: it can’t be changed later.</p>
    </form>
  );
}
