'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Gamepad2 } from 'lucide-react';
import { adminContentApi } from '@/lib/api/adminContent';
import { Tabs } from '@/components/ui/Tabs';
import { CatalogManager } from './CatalogManager';
import { GAMES_INFO, KID_GAMES_INFO } from './contentTypes';

type Tab = 'games' | 'kid-games';

/**
 * Admin → Manage Games: Games and Kid Games, a tab each, with every switch they have — the feature
 * itself, its blocks on the landing page and the user dashboard, and each game. No other admin screen
 * switches any of these; they show the state and link here.
 *
 * The tab is in the address (?tab=kid-games), so a refresh, a link or Back keeps it.
 */
export function GamesManager() {
  const router = useRouter();
  const tab: Tab = useSearchParams().get('tab') === 'kid-games' ? 'kid-games' : 'games';
  const stats = useQuery({ queryKey: ['admin', 'content', 'stats'], queryFn: async () => (await adminContentApi.stats()).data });
  const tabs = [
    { value: 'games' as const, label: 'Games', count: stats.data?.game.total },
    { value: 'kid-games' as const, label: 'Kid Games', count: stats.data?.kid_game.total },
  ];
  return (
    // Keyed: the other tab starts with its own search, filters and selection.
    <CatalogManager
      key={tab}
      info={tab === 'games' ? GAMES_INFO : KID_GAMES_INFO}
      header={{
        title: 'Manage Games',
        description: 'Switch every game on or off, and choose where it is shown. Games are managed only here.',
        icon: Gamepad2,
        tabs: (
          <Tabs
            tabs={tabs}
            value={tab}
            onChange={(next) => router.push(next === 'games' ? '/admin/games' : `/admin/games?tab=${next}`, { scroll: false })}
            aria-label="Kind of game"
            className="self-start"
          />
        ),
      }}
    />
  );
}
