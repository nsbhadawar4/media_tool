'use client';

import { useRef, type ReactNode } from 'react';
import { Camera, Upload } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { BILL_ACCEPT } from '@/lib/calculations/photo';

/** "Upload Bill" and, on a phone or tablet, "Take Photo" (its camera). */
export function BillPicker({ onPick, isLoading = false, uploadLabel = 'Upload Bill', children }: { onPick: (file: File) => void; isLoading?: boolean; uploadLabel?: string; children?: ReactNode }) {
  const upload = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const input = (ref: typeof upload, label: string, props: { accept: string; capture?: 'environment' }) => (
    <input
      ref={ref}
      type="file"
      tabIndex={-1}
      aria-label={label}
      className="hidden"
      {...props}
      onChange={(event) => {
        const file = event.target.files?.[0];
        // So the same photo can be chosen again.
        event.target.value = '';
        if (file) onPick(file);
      }}
    />
  );
  return (
    <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
      {input(upload, 'Choose a bill', { accept: BILL_ACCEPT })}
      {input(camera, 'Take a photo of the bill', { accept: 'image/jpeg,image/png', capture: 'environment' })}
      <Button className="min-h-13" isLoading={isLoading} onClick={() => upload.current?.click()}>
        {!isLoading && <Upload aria-hidden className="h-5 w-5" />}
        {isLoading ? 'Sending…' : uploadLabel}
      </Button>
      <span className="hidden pointer-coarse:contents">
        <Button variant="secondary" size="lg" className="min-h-13" disabled={isLoading} onClick={() => camera.current?.click()}>
          <Camera aria-hidden className="h-5 w-5" />
          Take Photo
        </Button>
      </span>
      {children}
    </div>
  );
}
