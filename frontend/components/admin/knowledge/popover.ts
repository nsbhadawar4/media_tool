/** Styles shared by the article form's pop-ups (category, date, location). */
export const POPOVER = 'absolute z-50 animate-pop-in rounded-xl border border-border-strong bg-surface-elevated shadow-pop';

/**
 * Whether a pop-up of this height belongs above its field: only when there is too little room between the
 * field and the save bar at the bottom of the screen, and more above it.
 */
export function opensUp(field: HTMLElement | null, height: number): boolean {
  if (!field) return false;
  const box = field.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - (window.innerWidth < 1024 ? 140 : 80);
  return below < height && box.top - 72 > below;
}
