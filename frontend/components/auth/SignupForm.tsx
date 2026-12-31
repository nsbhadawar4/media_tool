'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { Lock, Mail, UserRound } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthContext';
import { ApiError } from '@/lib/api/client';
import { needsSetup, postLoginPath } from '@/lib/auth/routes';
import { ageProblem } from '@/lib/auth/age';
import { passwordProblem } from '@/lib/auth/passwordRules';
import type { UserProfile } from '@/types/api';
import { AgeField } from './AgeField';
import { AuthField } from './AuthField';
import { AuthDivider, GoogleSignInButton } from './GoogleSignInButton';
import { AuthCard, authLinkClass } from './AuthCard';
import { FormAlert, SubmitButton } from './FormFeedback';

type Errors = Partial<Record<string, string>>;

/** Field errors from the backend's validation response, keyed by field name. */
function serverFieldErrors(err: unknown): Errors {
  if (!(err instanceof ApiError) || !Array.isArray(err.details)) return {};
  const out: Errors = {};
  for (const d of err.details as Array<{ path?: string; message?: string }>) {
    if (d?.path && d.message && !out[d.path]) out[d.path] = d.message;
  }
  return out;
}

function EmailSignupFields({ onSignedUp }: { onSignedUp: (user: UserProfile) => void }) {
  const { signup } = useAuth();
  const [v, setV] = useState({ name: '', email: '', age: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setV((prev) => ({ ...prev, [key]: e.target.value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  };

  // Browser-side checks are only for a quicker answer; the backend applies the same rules.
  const validate = (): Errors => {
    const e: Errors = {};
    if (!v.name.trim()) e.name = 'Please enter your name';
    if (!v.email.trim()) e.email = 'Please enter your email';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = 'Enter a valid email address';
    const age = ageProblem(v.age);
    if (age) e.age = age;
    const pw = passwordProblem(v.password);
    if (pw) e.password = pw;
    if (!v.confirmPassword) e.confirmPassword = 'Please confirm your password';
    else if (v.confirmPassword !== v.password) e.confirmPassword = 'Passwords do not match';
    return e;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const found = validate();
    if (Object.keys(found).length) return setErrors(found);

    setBusy(true);
    try {
      const user = await signup({ name: v.name.trim(), email: v.email.trim(), age: Number(v.age), password: v.password, confirmPassword: v.confirmPassword });
      setDone(true);
      onSignedUp(user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setErrors({ email: 'An account with this email already exists' });
      else {
        const fields = serverFieldErrors(err);
        if (Object.keys(fields).length) setErrors(fields);
        else setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <AuthField id="email-name" label="Full name" icon={<UserRound className="h-4 w-4" />} autoComplete="name" value={v.name} onChange={set('name')} error={errors.name} placeholder="Your name" />
      <AuthField id="email-email" label="Email" icon={<Mail className="h-4 w-4" />} type="email" autoComplete="email" value={v.email} onChange={set('email')} error={errors.email} placeholder="you@example.com" />
      <AgeField
        id="email-age"
        value={v.age}
        onChange={(age) => {
          setV((prev) => ({ ...prev, age }));
          setErrors((prev) => (prev.age ? { ...prev, age: undefined } : prev));
        }}
        error={errors.age}
      />
      <div className="flex flex-col gap-2.5 pb-1">
        <AuthField id="email-password" label="Password" icon={<Lock className="h-4 w-4" />} type="password" autoComplete="new-password" value={v.password} onChange={set('password')} error={errors.password} placeholder="Create a password" />
      </div>
      <AuthField id="email-confirm" label="Confirm password" icon={<Lock className="h-4 w-4" />} type="password" autoComplete="new-password" value={v.confirmPassword} onChange={set('confirmPassword')} error={errors.confirmPassword} placeholder="Repeat your password" />
      <FormAlert>{formError}</FormAlert>
      <SubmitButton busy={busy} done={done} idle="Create account" busyLabel="Creating account…" doneLabel="Account created" className="mt-1" />
    </form>
  );
}

/** Sign-up with Google or email. The account is created and signed in straight away. */
export function SignupForm() {
  const router = useNavigationRouter();

  // Signup sets the session cookie, so there is nothing left to sign in to.
  const onSignedUp = (user: UserProfile) => router.replace(postLoginPath(user.role, null, needsSetup(user)));

  return (
    <AuthCard
      width="md"
      title="Create your account"
      subtitle="Your own private space for photos, videos and documents."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className={authLinkClass}>
            Sign in
          </Link>
        </>
      }
    >
      <div className="mt-6 flex flex-col gap-4">
        <GoogleSignInButton mode="signup" />
        <AuthDivider label="or sign up with email" />
      </div>
      <div className="mt-5">
        <EmailSignupFields onSignedUp={onSignedUp} />
      </div>
    </AuthCard>
  );
}
