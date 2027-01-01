'use client';

import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CALCULATIONS_KEY, calculationsApi, type Calculation } from '@/lib/api/calculations';
import type { ApiResult } from '@/lib/api/client';
import { useToast } from '@/lib/toast/ToastContext';

/** One calculation, re-read every second or so while its bill is being read, and the way to change it. */
export function useCalculation(id: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const key = [...CALCULATIONS_KEY, 'one', id];
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await calculationsApi.get(id, signal)).data,
    refetchInterval: (q) => (q.state.data?.status === 'processing' ? 1200 : false),
  });

  /** Runs a change and shows the server's answer. Resolves to it, or null after telling the user what went wrong. */
  const change = useCallback(
    async (work: () => Promise<ApiResult<Calculation>>): Promise<Calculation | null> => {
      setBusy(true);
      try {
        const { data } = await work();
        await queryClient.cancelQueries({ queryKey: [...CALCULATIONS_KEY, 'one', id] });
        queryClient.setQueryData([...CALCULATIONS_KEY, 'one', id], data);
        void queryClient.invalidateQueries({ queryKey: [...CALCULATIONS_KEY, 'list'] });
        return data;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [id, queryClient, toast],
  );

  return { query, change, busy };
}
