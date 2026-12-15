import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ForgotPasswordFlow } from '@/components/auth/ForgotPasswordFlow';
import { AuthShell } from '@/components/auth/AuthShell';

export const metadata: Metadata = {
  title: 'Forgot password — media_tool',
};

const SESSION_COOKIE_NAME = process.env.NEXT_PUBLIC_SESSION_COOKIE_NAME ?? 'mt_session';

export default async function ForgotPasswordPage() {
  // Presence only: the form asks the server whose session it is, and the API enforces the rule.
  const hasSession = (await cookies()).has(SESSION_COOKIE_NAME);
  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Back in"
      highlight="a few steps"
      description="We'll send a code to confirm it's you, then you can choose a new password and carry on."
      image="/images/hero/reading.jpg"
      points={['A one-time code to your email or mobile', 'A fresh, strong password of your choice', 'Your files stay exactly where they were']}
    >
      <ForgotPasswordFlow hasSession={hasSession} />
    </AuthShell>
  );
}
