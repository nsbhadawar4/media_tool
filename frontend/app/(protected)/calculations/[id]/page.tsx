'use client';

import { useParams } from 'next/navigation';
import { CalculationWorkspace } from '@/components/calculations/CalculationWorkspace';

export default function CalculationPage() {
  const { id } = useParams<{ id: string }>();
  return <CalculationWorkspace key={id} id={id} />;
}
