'use client';

import { useState, type DragEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ListPlus, ReceiptText } from 'lucide-react';
import { BillPicker } from './BillPicker';
import { Button } from '@/components/ui/Button';
import { CALCULATIONS_KEY, calculationsApi, type Calculation } from '@/lib/api/calculations';
import type { ApiResult } from '@/lib/api/client';
import { prepareBill } from '@/lib/calculations/photo';
import { useNavigationRouter } from '@/lib/navigation/progress';
import { cn } from '@/utils/cn';

/** The way in: a bill to read (chosen, photographed or dropped here), or an empty list to fill in. */
export function StartCalculation() {
  const router = useNavigationRouter();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<'scan' | 'manual' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isOver, setIsOver] = useState(false);

  const start = async (kind: 'scan' | 'manual', work: () => Promise<ApiResult<Calculation>>) => {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const { data } = await work();
      queryClient.setQueryData([...CALCULATIONS_KEY, 'one', data.id], data);
      void queryClient.invalidateQueries({ queryKey: [...CALCULATIONS_KEY, 'list'] });
      router.push(`/calculations/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setBusy(null);
    }
  };
  const scan = (file: File) => void start('scan', async () => calculationsApi.scan(await prepareBill(file)));

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setIsOver(false);
    const file = event.dataTransfer.files[0];
    if (file) scan(file);
  };

  return (
    <section
      aria-label="Start a calculation"
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDrop={drop}
      className={cn('flex flex-col items-center rounded-3xl border-2 border-dashed px-5 py-8 text-center transition-colors sm:px-8 sm:py-10', isOver ? 'border-accent! bg-accent/5' : 'border-border-strong! bg-surface')}
    >
      <span className="icon-tile flex h-14 w-14 items-center justify-center rounded-2xl border">
        <ReceiptText aria-hidden className="h-7 w-7" strokeWidth={1.75} />
      </span>
      <p className="mt-4 max-w-xl text-base text-foreground-soft">
        Upload a shop bill, grocery list, handwritten note or purchase slip. We’ll try to read the items, quantities and prices for you.
      </p>
      <div className="mt-6 flex w-full justify-center">
        <BillPicker onPick={scan} isLoading={busy === 'scan'}>
          <Button variant="secondary" size="lg" className="min-h-13" disabled={busy !== null} isLoading={busy === 'manual'} onClick={() => void start('manual', calculationsApi.create)}>
            {busy !== 'manual' && <ListPlus aria-hidden className="h-5 w-5" />}
            Enter Items Manually
          </Button>
        </BillPicker>
      </div>
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-4 py-2.5 text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <p className="mt-5 text-xs text-muted">
        <span className="hidden lg:inline">You can also drop a bill here. </span>JPG, PNG, WebP or PDF. Only you can see your bills. An AI service reads the photo for you.
      </p>
    </section>
  );
}
