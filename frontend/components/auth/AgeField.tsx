import { Cake } from 'lucide-react';
import { ageDigits } from '@/lib/auth/age';
import { AuthField } from './AuthField';

/** The required age field of both signup forms and of the "add your age" step. Digits only. */
export function AgeField({ id, value, onChange, error, disabled }: { id: string; value: string; onChange: (value: string) => void; error?: string; disabled?: boolean }) {
  return (
    <AuthField
      id={id}
      label="Age"
      required
      icon={<Cake className="h-4 w-4" />}
      // Text with a number keypad: a number input also takes "e", "-" and "." and changes when scrolled over.
      inputMode="numeric"
      autoComplete="off"
      maxLength={3}
      value={value}
      onChange={(e) => onChange(ageDigits(e.target.value))}
      error={error}
      disabled={disabled}
      placeholder="Enter your age"
    />
  );
}
