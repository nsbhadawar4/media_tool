'use client';

import { Calculator } from 'lucide-react';
import { CalculationList } from '@/components/calculations/CalculationList';
import { StartCalculation } from '@/components/calculations/StartCalculation';
import { PageHeader } from '@/components/ui/PageHeader';

export default function CalculationsPage() {
  return (
    <div className="space-y-8">
      <div>
        <PageHeader icon={Calculator} title="Smart Calculation" description="Scan a bill, create an item list and calculate the total." />
        <StartCalculation />
      </div>
      <CalculationList />
    </div>
  );
}
