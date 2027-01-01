'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { CALCULATIONS_KEY, calculationsApi, type Calculation } from '@/lib/api/calculations';

/** The uploaded bill, to compare with: a photo that opens larger, or a PDF that opens in a new tab. */
export function BillPhoto({ calc }: { calc: Calculation }) {
  const [isLarge, setIsLarge] = useState(false);
  const isPdf = calc.file?.kind === 'pdf';
  const query = useQuery({
    queryKey: [...CALCULATIONS_KEY, 'file', calc.id, calc.file?.version],
    queryFn: ({ signal }) => calculationsApi.file(calc.id, signal),
    enabled: calc.file !== null,
    staleTime: Infinity,
    gcTime: 0,
    retry: 1,
  });
  const url = useObjectUrl(query.data);
  if (!calc.file) return null;

  return (
    <section aria-label="Your bill" className="overflow-hidden rounded-2xl border border-border bg-surface">
      {query.isError ? (
        <p className="px-5 py-8 text-center text-sm text-muted">The photo of this bill could not be loaded.</p>
      ) : !url ? (
        <Skeleton className="h-52 w-full" />
      ) : isPdf ? (
        <a href={url} target="_blank" rel="noreferrer" className="flex min-h-24 items-center justify-center gap-3 px-5 py-6 text-base font-medium text-accent-2 hover:underline">
          <FileText aria-hidden className="h-6 w-6" />
          Open your bill (PDF)
        </a>
      ) : (
        <button type="button" onClick={() => setIsLarge(true)} className="block w-full cursor-zoom-in" aria-label="See the bill larger">
          {/* eslint-disable-next-line @next/next/no-img-element -- a private blob: next/image can't load it */}
          <img src={url} alt="Your bill" className="max-h-64 w-full bg-surface-hover object-contain lg:max-h-96" />
          <span className="block border-t border-border px-4 py-2.5 text-sm font-medium text-muted">Tap to see it larger</span>
        </button>
      )}
      {url && !isPdf && (
        <Modal isOpen={isLarge} onClose={() => setIsLarge(false)} title="Your bill" size="xl">
          {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
          <img src={url} alt="Your bill" className="mx-auto h-auto w-full max-w-3xl rounded-xl" />
        </Modal>
      )}
    </section>
  );
}

/** An address for a blob while it is shown, freed afterwards. */
function useObjectUrl(blob: Blob | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address exists only once created here, and is revoked below
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return blob ? url : null;
}
