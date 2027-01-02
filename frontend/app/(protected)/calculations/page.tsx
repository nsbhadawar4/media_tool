import { Upload } from 'lucide-react';
import { BillPlaces } from '@/components/calculations/BillPlaces';
import { StartCalculation } from '@/components/calculations/StartCalculation';
import { PageHeader } from '@/components/ui/PageHeader';

export default function UploadBillPage() {
  return (
    <div className="space-y-6">
      <div>
        <PageHeader icon={Upload} title="Upload Bill" description="Add a photo of your bill. We make the list and the total for you." />
        <StartCalculation />
      </div>
      <BillPlaces />
    </div>
  );
}
