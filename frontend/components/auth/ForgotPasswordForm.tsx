'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Mail } from 'lucide-react';
import { authApi } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';
import { homePathForRole } from '@/lib/auth/routes';
import type { UserProfile } from '@/types/api';
import { AuthField } from './AuthField';
import { AuthCard, authLinkClass } from './AuthCard';
import { FormAlert, SubmitButton } from './FormFeedback';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Step 1 of ForgotPasswordFlow. Moves on to the OTP step once the backend has accepted the
 * request. The backend answers every address the same way — it never says whether an account
 * exists — so the next step is worded for either case.
 *
 * Signed in (`account`), the email is that account's and can't be changed.
 */
export function ForgotPasswordForm({
  account = null,
  checking = false,
  initialEmail = '',
  onSent,
}: {
  account?: UserProfile | null;
  /** Still finding out who is signed in. */
  checking?: boolean;
  initialEmail?: string;
  onSent: (email: string) => void;
}) {
  const [typed, setEmail] = useState(initialEmail);
  const email = account ? (account.email ?? '') : typed;
  // Signed up with a mobile number: there is no address to send a code to.
  const noEmail = account !== null && !account.email;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | undefined>();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (checking || noEmail) return;
    setError(null);
    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setEmailError(trimmed ? 'Enter a valid email address' : 'Please enter your email');
      return;
    }
    setEmailError(undefined);
    setIsSubmitting(true);
    try {
      await authApi.forgotPassword({ email: trimmed });
      onSent(trimmed);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCard
      step={{ current: 1, total: 3, label: 'Your email' }}
      title={account ? 'Reset your password' : 'Forgot your password?'}
      subtitle={account ? 'We’ll send a 4-digit code to the email of the account you’re signed in to.' : 'Enter the email you signed up with and we’ll send you a 4-digit code.'}
      footer={
        <Link href={account ? homePathForRole(account.role) : '/login'} className={`${authLinkClass} inline-flex items-center gap-1.5`}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          {account ? 'Back to your account' : 'Back to sign in'}
        </Link>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="mt-7 flex flex-col gap-4">
        <AuthField
          id="email"
          label="Email"
          icon={<Mail className="h-4 w-4" />}
          type="email"
          autoComplete="email"
          autoFocus={!initialEmail && !account && !checking}
          readOnly={account !== null}
          disabled={checking}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setEmailError(undefined);
          }}
          error={emailError}
          placeholder="you@example.com"
        />
        {account && !noEmail && <p className="-mt-2 text-xs text-muted">To reset a different account, sign out first.</p>}
        <FormAlert>{error ?? (noEmail ? 'Your account has no email address, so a code can’t be sent. Change your password from your Profile instead.' : null)}</FormAlert>
        <SubmitButton busy={isSubmitting} disabled={checking || noEmail} idle="Send code" busyLabel="Sending code…" className="mt-1" />
      </form>
    </AuthCard>
  );
}
