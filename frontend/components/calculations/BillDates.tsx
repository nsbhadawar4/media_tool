import { CalendarDays, Pencil, Trash2, type LucideIcon } from 'lucide-react';
import type { CalculationSummary } from '@/lib/api/calculations';
import { fullDateTime, recentDateTime } from '@/lib/calculations/format';
import { cn } from '@/utils/cn';

/** When a bill was added (with the day), last edited and deleted: one quiet line each, or side by side. */
export function BillDates({ calc, inline = false }: { calc: Pick<CalculationSummary, 'createdAt' | 'editedAt' | 'trashedAt' | 'file'>; inline?: boolean }) {
  const dates: Array<{ icon: LucideIcon; label: string; value: string }> = [
    { icon: CalendarDays, label: calc.file ? 'Uploaded' : 'Written', value: fullDateTime(calc.createdAt) },
    ...(calc.editedAt ? [{ icon: Pencil, label: 'Last edited', value: recentDateTime(calc.editedAt) }] : []),
    ...(calc.trashedAt ? [{ icon: Trash2, label: 'Deleted', value: recentDateTime(calc.trashedAt) }] : []),
  ];
  return (
    <dl className={cn('text-[13px]', inline ? 'flex flex-wrap gap-x-5 gap-y-1' : 'space-y-1.5')}>
      {dates.map(({ icon: Icon, label, value }) => (
        <div key={label} className={cn('flex items-center gap-2', !inline && 'justify-between')}>
          <dt className="inline-flex shrink-0 items-center gap-1.5 text-muted">
            <Icon aria-hidden className="h-3.5 w-3.5" />
            {label}
          </dt>
          <dd className={cn('font-medium text-foreground-soft', !inline && 'text-right')}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
