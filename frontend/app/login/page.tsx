import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/LoginForm';
import { AUTH_WIDTH } from '@/components/auth/AuthCard';
import { AuthShell } from '@/components/auth/AuthShell';
import { SignupSuccessNotice } from '@/components/auth/SignupSuccessNotice';
import { PasswordResetSuccessNotice } from '@/components/auth/PasswordResetSuccessNotice';
import { SessionExpiredNotice } from '@/components/auth/SessionExpiredNotice';

export const metadata: Metadata = {
  title: 'Sign in — media_tool',
};

/**
 * The public sign-in page, for normal accounts. Administrators sign in on their own page,
 * /admin/login; the backend refuses an administrator account here.
 *
 * A visitor who still has a session never sees this: proxy.ts sends them to their own area
 * before it renders.
 */
export default function LoginPage() {
  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Pick up where"
      highlight="you left off"
      description="Sign in to your private library of photos, videos and documents, and keep learning class by class."
      image="/images/hero/library.jpg"
      points={['Photos, videos and documents in one place', 'Classes and kid games that remember progress', 'Private by default, yours alone']}
    >
      <div className={`w-full ${AUTH_WIDTH}`}>
        <Suspense fallback={null}>
          <SignupSuccessNotice />
        </Suspense>
        <Suspense fallback={null}>
          <PasswordResetSuccessNotice />
        </Suspense>
        <Suspense fallback={null}>
          <SessionExpiredNotice />
        </Suspense>
        <Suspense fallback={null}>
          <LoginForm />
        </Suspense>
      </div>
    </AuthShell>
  );
}
