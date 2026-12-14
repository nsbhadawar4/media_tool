/**
 * Password rule for new accounts and new passwords: at least 3 characters, any characters. The
 * same rule the backend enforces (backend/src/validators/authValidators.ts: strongPassword); the
 * server is still the one that decides.
 */
export const PASSWORD_MIN_LENGTH = 3;

/** The problem with a password, phrased as an error, or null when it is acceptable. */
export function passwordProblem(password: string): string | null {
  if (password.length > 200) return 'Password is too long';
  if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters`;
  return null;
}
