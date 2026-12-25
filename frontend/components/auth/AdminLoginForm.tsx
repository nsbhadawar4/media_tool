'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { Lock, Mail } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { ApiError } from '@/lib/api/client';
import { LOGIN_PATH, postLoginPath } from '@/lib/auth/routes';
import { AuthField } from './AuthField';
import { AuthCard, authLinkClass } from './AuthCard';
import { FormAlert, SubmitButton } from './FormFeedback';
import { LoginPortalSwitch } from './LoginPortalSwitch';

/**
 * The admin panel's own sign-in form (/admin/login). Email and password only: no Google, no
 * mobile number and no signup, since administrator accounts are created by the operator
 * (scripts/create-admin), never by the public.
 *
 * It posts to /api/auth/admin/login, which accepts administrator accounts only. A normal
 * account is refused there and pointed back to /login, just as an administrator is refused on
 * the public form, so each page only ever opens its own area.
 */
export function AdminLoginForm() {
  const router = useNavigationRouter();
  const searchParams = useSearchParams();
  const { adminLogin } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState<{ message: string; notAdmin: boolean } | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const user = await adminLogin(email, password, rememberMe);
      setSignedIn(true);
      router.replace(postLoginPath(user.role, searchParams.get('from')));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? { message: err.message, notAdmin: err.code === 'NOT_AN_ADMIN' }
          : { message: 'Something went wrong. Please try again.', notAdmin: false },
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCard
      title="Admin sign in"
      subtitle="For administrators managing users, content and settings."
      footer={
        <>
          Not an administrator?{' '}
          <Link href={LOGIN_PATH} className={authLinkClass}>
            Go to regular sign-in
          </Link>
        </>
      }
    >
      <div className="mt-6">
        <LoginPortalSwitch current="admin" />
      </div>

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4">
        <AuthField
          id="admin-email"
          label="Admin email"
          icon={<Mail className="h-4 w-4" />}
          type="email"
          required
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="admin@example.com"
        />

        <AuthField
          id="admin-password"
          label="Password"
          icon={<Lock className="h-4 w-4" />}
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-muted">
          <label className="flex cursor-pointer select-none items-center gap-2 transition hover:text-foreground-soft">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 cursor-pointer rounded border-border accent-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            />
            Remember me
          </label>
          <Link href="/forgot-password" className={authLinkClass}>
            Forgot password?
          </Link>
        </div>

        <FormAlert>
          {error && (
            <>
              {error.message}
              {error.notAdmin && (
                <>
                  {' '}
                  <Link href={LOGIN_PATH} className="font-semibold underline">
                    Sign in here instead
                  </Link>
                </>
              )}
            </>
          )}
        </FormAlert>

        <SubmitButton
          busy={isSubmitting}
          done={signedIn}
          idle="Sign in to admin panel"
          busyLabel="Signing in…"
          doneLabel="Signed in"
          className="mt-1"
        />
      </form>
    </AuthCard>
  );
}
