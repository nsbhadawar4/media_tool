import type { Metadata } from 'next';
import { SignupForm } from '@/components/auth/SignupForm';
import { AuthShell } from '@/components/auth/AuthShell';

export const metadata: Metadata = {
  title: 'Create account — media_tool',
};

export default function SignupPage() {
  return (
    <AuthShell
      eyebrow="Create your account"
      title="Your own private"
      highlight="media space"
      description="One account for your photos, videos and documents, plus classes and games that make learning feel like play."
      image="/images/hero/classroom.jpg"
      points={['Free to start, upgrade any time', 'Upload, organise and find files fast', 'Learn by class, from Class 1 to 5']}
    >
      <SignupForm />
    </AuthShell>
  );
}
