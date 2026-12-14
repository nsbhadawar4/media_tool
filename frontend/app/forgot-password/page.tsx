import type { Metadata } from 'next';
import { ForgotPasswordFlow } from '@/components/auth/ForgotPasswordFlow';
import { AuthShell } from '@/components/auth/AuthShell';

export const metadata: Metadata = {
  title: 'Forgot password — media_tool',
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Back in"
      highlight="a few steps"
      description="We'll send a code to confirm it's you, then you can choose a new password and carry on."
      image="/images/hero/reading.jpg"
      points={['A one-time code to your email or mobile', 'A fresh, strong password of your choice', 'Your files stay exactly where they were']}
    >
      <ForgotPasswordFlow />
    </AuthShell>
  );
}
