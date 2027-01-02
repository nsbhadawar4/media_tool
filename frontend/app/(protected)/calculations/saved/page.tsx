import { ListChecks } from 'lucide-react';
import { BillList } from '@/components/calculations/BillList';
import { PageHeader } from '@/components/ui/PageHeader';

export default function SavedListsPage() {
  return (
    <div>
      <PageHeader icon={ListChecks} title="Saved Lists" description="Lists you have checked and saved. They stay here until you delete them." />
      <BillList kind="saved" />
    </div>
  );
}
