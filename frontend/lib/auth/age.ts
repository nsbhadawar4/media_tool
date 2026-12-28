/** The ages an account can have (mirrors the backend's validators, which decide). */
export const MIN_AGE = 1;
export const MAX_AGE = 120;

/** Keeps what is typed into an age field to digits: no letters, signs, decimals or exponents. */
export const ageDigits = (value: string): string => value.replace(/\D/g, '').slice(0, 3);

/** What is wrong with a typed age, or null. Only for a quicker answer; the server applies the same rule. */
export function ageProblem(value: string): string | null {
  if (!value.trim()) return 'Please enter your age';
  if (!/^\d+$/.test(value.trim())) return 'Enter your age as a number';
  const age = Number(value);
  return age < MIN_AGE || age > MAX_AGE ? `Enter an age between ${MIN_AGE} and ${MAX_AGE}` : null;
}
