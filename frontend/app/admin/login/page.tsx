import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AdminLoginForm } from '@/components/auth/AdminLoginForm';
import { AUTH_WIDTH } from '@/components/auth/AuthCard';
import { AuthShell } from '@/components/auth/AuthShell';
import { PasswordResetSuccessNotice } from '@/components/auth/PasswordResetSuccessNotice';
import { SessionExpiredNotice } from '@/components/auth/SessionExpiredNotice';

export const metadata: Metadata = {
  title: 'Admin sign in — media_tool',
  robots: { index: false, follow: false },
};

/**
 * The admin panel's own sign-in page. Administrators sign in here and land in /admin; normal
 * accounts use /login and land in their own library. The backend enforces the split
 * (POST /api/auth/admin/login accepts administrators only, /api/auth/login refuses them), so
 * each page can only ever open its own area.
 *
 * A signed-out visit to any /admin page is sent here by proxy.ts. An administrator who is
 * already signed in never sees it; someone signed in with a normal account does, so they can
 * switch to the administrator account.
 */
export default function AdminLoginPage() {
  return (
    <AuthShell
      eyebrow="Administration"
      title="Manage"
      highlight="media_tool"
      description="Sign in with an administrator account to manage users, classes, courses, content and site settings."
      image="/images/hero/study.jpg"
      points={['Users, plans and account activity', 'Classes, courses and learning content', 'Reviews, appearance and site settings']}
    >
      <div className={`w-full ${AUTH_WIDTH}`}>
        <Suspense fallback={null}>
          <PasswordResetSuccessNotice />
        </Suspense>
        <Suspense fallback={null}>
          <SessionExpiredNotice />
        </Suspense>
        <Suspense fallback={null}>
          <AdminLoginForm />
        </Suspense>
      </div>
    </AuthShell>
  );
}
