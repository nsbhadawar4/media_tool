'use client';

import { useEffect, useState } from 'react';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { ForgotPasswordForm } from './ForgotPasswordForm';
import { VerifyOtpForm } from './VerifyOtpForm';
import { NewPasswordForm } from './NewPasswordForm';
import { useAuth } from '@/lib/auth/AuthContext';
import { homePathForRole } from '@/lib/auth/routes';

type Step =
  | { name: 'email'; email?: string }
  | { name: 'otp'; email: string }
  | { name: 'password'; resetToken: string };

/**
 * `hasSession`: a session cookie is present. Someone signed in can only reset their own account (the
 * API refuses any other address), so the form is filled in with their email and locked to it.
 */
export function ForgotPasswordFlow({ hasSession = false }: { hasSession?: boolean }) {
  const router = useNavigationRouter();
  const { user, refresh } = useAuth();
  // Public pages skip the app's session check, so after a direct visit or a refresh it is asked for here.
  const [checking, setChecking] = useState(hasSession && !user);
  useEffect(() => {
    if (checking) void refresh().finally(() => setChecking(false));
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [step, setStep] = useState<Step>({ name: 'email' });

  switch (step.name) {
    case 'email':
      return <ForgotPasswordForm account={user} checking={checking} initialEmail={step.email} onSent={(email) => setStep({ name: 'otp', email })} />;
    case 'otp':
      return (
        <VerifyOtpForm
          email={step.email}
          canChangeEmail={!user}
          onVerified={(resetToken) => setStep({ name: 'password', resetToken })}
          onChangeEmail={() => setStep({ name: 'email', email: step.email })}
        />
      );
    case 'password':
      return (
        <NewPasswordForm resetToken={step.resetToken} onSuccess={(user) => router.replace(homePathForRole(user.role))} />
      );
  }
}
