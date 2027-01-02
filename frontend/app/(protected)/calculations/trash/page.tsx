import { Trash2 } from 'lucide-react';
import { BillList } from '@/components/calculations/BillList';
import { PageHeader } from '@/components/ui/PageHeader';

export default function DeletedBillsPage() {
  return (
    <div>
      <PageHeader icon={Trash2} title="Deleted Bills" description="Nothing is removed by itself. Bring a bill back, or delete it forever." />
      <BillList kind="trash" />
    </div>
  );
}
