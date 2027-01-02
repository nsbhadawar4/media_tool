import { ReceiptText } from 'lucide-react';
import { BillList } from '@/components/calculations/BillList';
import { PageHeader } from '@/components/ui/PageHeader';

export default function UploadedBillsPage() {
  return (
    <div>
      <PageHeader icon={ReceiptText} title="Uploaded Bills" description="Every bill you uploaded or wrote yourself. Press View to see one, or Edit to change it." />
      <BillList kind="bills" />
    </div>
  );
}
