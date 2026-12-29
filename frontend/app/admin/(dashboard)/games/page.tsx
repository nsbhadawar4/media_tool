import { Suspense } from 'react';
import { GamesManager } from '@/components/admin/content/GamesManager';

/** /admin/games(?tab=kid-games): Manage Games — the one place where games are switched on and off. */
export default function AdminGamesPage() {
  // The open tab is read from the address, in the browser.
  return (
    <Suspense>
      <GamesManager />
    </Suspense>
  );
}
