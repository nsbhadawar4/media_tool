'use client';

import { Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { CalculationWorkspace } from '@/components/calculations/CalculationWorkspace';

function Bill() {
  const { id } = useParams<{ id: string }>();
  return <CalculationWorkspace key={id} id={id} startEditing={useSearchParams().get('edit') === '1'} />;
}

export default function BillPage() {
  return (
    <Suspense fallback={null}>
      <Bill />
    </Suspense>
  );
}
