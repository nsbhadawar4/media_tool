/** How an account is shown where an email used to be assumed: its email. */
export function accountLabel(user: { email: string | null }): string {
  return user.email ?? '—';
}
